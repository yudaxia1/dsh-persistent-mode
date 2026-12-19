import { createHash } from 'node:crypto'
import { isIdentifier, requestsReportOnly } from '../shared.mjs'
import {names, pendingChecks} from './acceptance.mjs'

const goalTools = new Set(['get_goal','update_goal','create_goal'])
const checks = new Set(['read','glob','grep','list','get_goal','job_list','job_output','ask_user_question'])
const safeTool = name => isIdentifier(name) ? name.slice(0,60) : 'tool'
const waitTools = new Set(['job_output','wait_agent'])
const digest = value=>createHash('sha256').update(value).digest('hex')

export function resetFailures(s) {
  s.failure=null
  Object.assign(s.record,{repeated:false,failures:0,failedTool:null})
}

// Count consecutive automatic *rounds*, not retries in the same turn.
// Signatures and diagnostics are process-local and are never serialized.
function trackFailure(s,call,msg,ok) {
  const r=s.record
  if (r.pauseReason || waitTools.has(call.name) || call.cancelled || r.end) return
  if (ok) {resetFailures(s);return}
  if (!r.round) return
  const signature=digest(call.signature+' '+(call.reason??JSON.stringify(msg.content??null)))
  const same=signature===s.failure?.signature
  if (same && s.failure.round===r.round) return
  r.failures=(same && s.failure.round+1===r.round)?r.failures+1:1
  r.failedTool=call.name
  r.repeated=r.failures>=2
  s.failure={signature,round:r.round}
}

export function toolOutcome(s,exec,result) {
  const call=s.calls.get(exec.callId)
  if (!call) return
  const v=result.value
  const code=result.error?.info?.code
  call.cancelled=v?.aborted===true || code==='ABORTED' || code==='ABORTED_BEFORE_DISPATCH' || exec.signal?.aborted
  if (result.isError) call.reason=digest(String(code??'')+' '+String(result.error?.message??''))
  if ((exec.name==='pwsh' || exec.name==='bash') && v?.kind==='foreground') {
    call.failed=v.timedOut || v.signal!=null || v.exitCode!==0
    if (call.failed) call.reason=digest(JSON.stringify([v.exitCode,v.signal,v.timedOut,v.stderr?.text,v.stdout?.text]))
  }
}

export function reportGuard(name, args, goalId) {
  if (checks.has(name)) return
  if (name === 'update_goal' && goalId && args?.goal_id === goalId && ['blocked','complete'].includes(args.action)) return
  return '本次持续任务已切换到只报告。禁止写入、命令、新任务及其他有副作用的工具。请基于已有证据汇报，说明未验证项。'
}

export function isHuman(msg) {
  return msg?.source?.kind === 'user' && !msg.source.principal
}
export function wantsReport(msg) {
  return isHuman(msg) && Array.isArray(msg.content) &&
    requestsReportOnly(msg.content.map(b=>b.type === 'text' ? b.text : '').join(''))
}

export const openJob = state => state === 'running' || state === 'stopping'
// rc.3/4 type their notice source but put the ID only in the generated
// prefix. Never match a user string, a label, a summary or tool body text.
export function noticeJobId(message) {
  if (message.source?.kind !== 'tool-jobs' || message.source.form !== 'notice') return
  const first = message.content?.[0]
  if (first?.type !== 'text') return
  return /^background job ([A-Za-z0-9_.:-]+)(?=\s|$)/.exec(first.text)?.[1]
}
export function getJob(ctx, sessionId, job) {
  try {
    const live = ctx.jobs.get(job.id, sessionId)
    if (live.owner === sessionId && live.startedAt === job.startedAt) return live
  } catch { /* closed, unknown or inaccessible */ }
}
export function readJob(ctx, sessionId, job) {
  const live = getJob(ctx,sessionId,job)
  if (!live) return openJob(job.state) ? {...job,state:'unknown'} : job
  return {...job,state:live.status,exitCode:Number.isSafeInteger(live.exitCode) ? live.exitCode : job.exitCode}
}

function rememberJob(state, data, seq) {
  const jobs = state.record.jobs
  if (!isIdentifier(data.jobId) || !Number.isSafeInteger(data.startedAt)) return
  let job = jobs.find(j => j.id === data.jobId)
  if (job) return job.startedAt === data.startedAt ? job : undefined
  if (jobs.length >= 24) {
    const i = jobs.findIndex(j=>!openJob(j.state))
    if (i < 0) return
    jobs.splice(i,1)
  }
  job = {id:data.jobId,kind:safeTool(data.kind),startedAt:data.startedAt,state:'running',exitCode:null,seq}
  jobs.push(job)
  return job
}

// Observations only. Never call jobs.read, consume a wake or enqueue a message.
export function observe(ctx, state, event) {
  const {record:r,agent,calls} = state
  const {data:d, type, seq} = event
  if (type === 'job/settled' && d.owner === agent.id) {
    const job = r.jobs.find(j=>j.id === d.jobId && j.startedAt === d.startedAt)
    if (!job || !['completed','failed','killed'].includes(d.status)) return false
    const live = getJob(ctx,agent.id,job)
    job.state = d.status
    job.seq = seq
    if (Number.isSafeInteger(live?.exitCode)) job.exitCode = live.exitCode
    return true
  }
  if (type === 'turn/end') {
    state.inRound = false
    state.waiting = null
    calls.clear()
    state.manualWakes.clear()
    return false
  }
  if (r.end && !state.inRound) return false
  if (type === 'user/message') {
    if (d.source?.kind === 'goal' && d.source.goalId === r.goalId && d.source.round > 0) {
      state.inRound = true
      r.round = d.source.round
      return true
    }
    if (isHuman(d) && !r.end && !r.pauseReason && d.id !== state.initialId) {
      if (!state.inRound && !r.failures) return false
      if (wantsReport(d)) r.reportOnly = true
      resetFailures(state)
      if (state.inRound) r.adjusted++
      return true
    }
    return false
  }
  if (!state.inRound || r.end === 'ended') return false
  if (type==='assistant/message') {
    r.steps++
    const count=n=>Number.isSafeInteger(n) && n>0?n:0
    r.tokens+=count(d.usage?.totalTokens)
    r.cacheRead+=count(d.usage?.cacheReadTokens)
    return true
  }
  if (type === 'job/registered' && d.owner === agent.id) {
    return Boolean(rememberJob(state,d,seq))
  }
  if (type === 'tool/call') {
    if (goalTools.has(d.name)) return false
    // Keep an in-memory fingerprint only, never persist command arguments.
    let raw=d.arguments
    if (d.name==='pwsh'||d.name==='bash') {
      try {
        const a=JSON.parse(raw)
        if (typeof a.command==='string') raw=JSON.stringify([a.command,a.workdir,a.sandbox_permissions,a.run_in_background])
      } catch { /* malformed calls retain their original signature */ }
    }
    const signature = digest(d.name+' '+raw)
    calls.set(d.callId,{name:safeTool(d.name),signature})
    if (d.name === 'job_output') {
      try {
        const args = JSON.parse(d.arguments)
        if (isIdentifier(args.job_id)) {
          const job = ctx.jobs.get(args.job_id,agent.id)
          // A producer can register a job in pre-step before the admission
          // event. Include it only on an explicit read in this run.
          if (job.owner === agent.id && job.startedAt >= r.start) {
            const tracked=rememberJob(state,{...job,jobId:args.job_id},seq)
            if (tracked) Object.assign(tracked,readJob(ctx,agent.id,tracked))
          }
          if (args.wait === true && job.owner === agent.id && openJob(job.status)) {
            state.waiting = {callId:d.callId,kind:safeTool(job.kind)}
          }
        }
      } catch { /* DSH validates malformed tool calls. */ }
    }
    return d.name === 'job_output'
  }
  if (type !== 'tool/result') return false
  const msg = d.message
  const call = calls.get(msg.toolCallId)
  if (!call) return false
  calls.delete(msg.toolCallId)
  if (state.waiting?.callId === msg.toolCallId) state.waiting = null
  const manualWake=state.manualWakes.delete(msg.toolCallId)
  const ok = msg.isError === false && !call.failed
  trackFailure(state,call,msg,ok)
  r.evidence.push({seq,name:call.name,ok,round:r.round,...manualWake?{manualWake:true}:{}})
  if (r.evidence.length > 12) r.evidence.shift()
  return true
}

export function guidance(record) {
  const pending=pendingChecks(record)
  return [
    '∞ 持续任务。按当前目标推进，尊重用户最新调整和现有权限。不要扩大任务。截止时间 '+new Date(record.deadline).toISOString()+'。',
    '已有后台任务用 job_output(wait=true) 等待。经用户授权跟踪外部状态时可用 wait_agent(timeout_ms) 等待 10 秒到 1 小时，到时复查，勿超过剩余时间。即时插话优先。用户点击立即检查仅打断等待，不要重复启动作业或轮询模型。',
    '已用自动轮次 '+record.round+' / '+record.cap+'。请基于最新证据推进具体下一步。',
    record.checks.length && !record.reportOnly?'用户要求严格验收。'+(pending.length?
      '必须在当前本地项目根目录用原生 pwsh 或 bash 分别执行以下精确命令，不拼接其他命令，不改变工作目录。尚未通过的检查为 '+names(pending)+'。'+
      (record.denied?'本次仅剩一次修正机会。':''):'指定检查均已通过。')+
      '修改会使旧结果失效。只有确认所有检查通过后再提交完成。无法执行时说明缺口，请求用户接手。':'',
    '按验收项复查，并区分已通过、未通过、未验证。交付前使用 get_goal 获取当前修订，达成目标后用 update_goal(action="complete") 收尾，再向用户给出结论、证据和缺口。遇到持续的具体阻碍请说明，符合原生条件时用 blocked。不可自行提权、延长预算或绕过审批。',
    record.reportOnly ? '用户已要求只报告。禁止修改文件、执行命令、新建任务或委派。可读取已有证据和已有任务输出，按只报告的范围交付。' : '',
    record.jobs.length ? '本次已登记的后台任务 ID 为 '+record.jobs.map(j=>j.id).join('、')+'。恢复时先核对 job_list，按需用 job_output 收取尚未读取的结果。' : '',
    record.repeated ? '已出现跨轮重复失败，请基于新证据调整方案，避免重复相同操作。' : '',
  ].filter(Boolean).join('\n')
}
