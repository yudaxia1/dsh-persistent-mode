import {watch} from 'node:fs'
import {homedir} from 'node:os'
import {isAbsolute,parse,resolve} from 'node:path'
import {CHECKS} from '../shared.mjs'

const shell = new Set(['pwsh','bash'])
const nonWriting = new Set(['read','read_image','glob','grep','list','get_goal','update_goal',
  'job_list','job_output','ask_user_question','wait_agent','list_agents','todo_write','update_plan'])

export function newChecks(ids=[]) {
  return ids.map(id=>({id,state:'missing',jobId:null,seq:null,exitCode:null,round:0,revision:0,attempts:0}))
}

export function directory(ctx,agent) {
  try {
    const wd=ctx.workingDirectory
    if (!wd || wd.host(agent.session)) return null
    const path=wd.get(agent.session)
    if (!isAbsolute(path)) return null
    const root=resolve(path)
    if (root===parse(root).root || root===resolve(homedir())) return null
    return root
  } catch {return null}
}

// Only strict checks and independent reviews observe filenames. No file contents, paths or commands
// are kept in storage. A dropped watcher cannot leave a valid "passed" badge.
export function watchProject(root,dirty) {
  const watcher=watch(root,{recursive:true,persistent:false},(_event,file)=>{
    // Ignore well-known transient output inside the project. Explicit tool
    // mutations still invalidate evidence, even in these directories.
    if (file && /^(?:\.git[\\/]index\.lock$|(?:\.pytest_cache|\.cache|coverage|dist|target|build|\.next)[\\/]|(?:\.pytest_cache|\.cache|coverage|dist|target|build|\.next)$)/.test(file)) return
    dirty(false)
  })
  watcher.on('error',()=>dirty(true))
  return ()=>watcher.close()
}

export function initChecks(s,ctx,watchFn,onDirty) {
  s.checkCalls=new Map()
  s.checkJobs=new Map()
  s.workspace=directory(ctx,s.agent)
  s.ensureWatch=()=>{
    if (s.unwatch) return true
    if (!s.workspace || s.workspace!==directory(ctx,s.agent)) return false
    try {
      const token=Symbol()
      s.watchToken=token
      s.unwatch=watchFn(s.workspace,failed=>{
        if (s.watchToken!==token || s.record.end) return
        if (failed) closeWatch(s)
        onDirty(invalidate(s))
      })
      return typeof s.unwatch==='function'
    } catch {closeWatch(s);return false}
  }
}

export function closeWatch(s) {
  s.watchToken=null
  try { s.unwatch?.() } catch { /* host teardown */ }
  s.unwatch=null
}

// A late job or a stale approval can never bring a discarded attempt back.
export function invalidate(s) {
  let changed=false
  for (const c of s.record.checks) {
    if (c.state==='passed' || c.state==='running') {
      c.state='stale'
      changed=true
    }
  }
  s.checkCalls.clear()
  s.checkJobs.clear()
  return changed
}

export function pendingChecks(r) {
  return r.checks.filter(c=>c.state!=='passed' || c.revision!==r.revision)
}
export const names = checks=>checks.map(c=>CHECKS[c.id]??'未知检查').join('、')

function available(s,x) {
  const {check:c,revision,runId}=x
  return !s.record.end && s.record.runId===runId && s.record.revision===revision &&
    c.state==='running' && c.attempts===x.attempt && Boolean(s.unwatch)
}

function settle(s,x) {
  const c=x.check
  if (!available(s,x) || !x.returned) return
  if (x.invalid || !x.job || x.returned==='foreground' && !x.finished) {
    c.state='unknown'
  } else if (!x.finished) return
  else if (!x.validExit || x.returned==='foreground' && x.code!==x.exitCode) {
    c.state='unknown'
  } else {
    c.exitCode=x.exitCode
    c.state=x.exitCode===0?'passed':'failed'
  }
  if (x.job) s.checkJobs.delete(x.job)
  s.checkCalls.delete(x.callId)
}

export function startCheck(ctx,s,exec) {
  if (!s.record.checks.length || nonWriting.has(exec.name)) return false
  const a=exec.arguments
  const c=shell.has(exec.name) && s.record.checks.find(c=>CHECKS[c.id]===a?.command?.trim?.())
  // Other commands may have side effects. Never infer safety by parsing shell syntax.
  if (!c || exec.host || !s.workspace || directory(ctx,s.agent)!==s.workspace ||
      (a.workdir!=null && (typeof a.workdir!=='string' || resolve(s.workspace,a.workdir)!==s.workspace))) {
    return invalidate(s)
  }
  if (c.state==='running') {
    invalidate(s)
    return true
  }
  Object.assign(c,{state:'running',attempts:c.attempts+1,revision:s.record.revision,round:s.record.round,
    jobId:null,exitCode:null,seq:null})
  if (!s.ensureWatch() || !exec.callId || !exec.rootCallId) {c.state='unknown';return true}
  s.checkCalls.set(exec.callId,{check:c,callId:exec.callId,root:exec.rootCallId,token:exec.token,
    attempt:c.attempts,revision:c.revision,tool:exec.name,runId:s.record.runId})
  return true
}

// Validate the identity echoed by the DSH job producer, not a model-visible
// tool message or a label on its own. Foreground jobs can be evicted on return.
export function checkJob(ctx,s,event) {
  const {type,data:d,seq}=event
  if (d.owner!==s.agent.id || !s.record.checks.length || s.record.end) return false
  if (type==='job/registered') {
    const x=s.checkCalls.get(d.toolCall?.callId)
    if (!x || !available(s,x) || d.toolCall.rootCallId!==x.root || d.kind!==x.tool ||
        typeof d.label!=='string' || d.label.trim()!==CHECKS[x.check.id] ||
        d.startedAt<s.record.start || !Number.isSafeInteger(d.startedAt) ||
        !s.record.jobs.some(j=>j.id===d.jobId && j.startedAt===d.startedAt)) return false
    if (x.job) {x.invalid=true;return true}
    x.job=d.jobId
    x.startedAt=d.startedAt
    Object.assign(x.check,{jobId:d.jobId,seq})
    s.checkJobs.set(x.job,x)
    return true
  }
  const x=s.checkJobs.get(d.jobId)
  if (!x || !available(s,x) || x.finished || d.startedAt!==x.startedAt ||
      d.toolCall?.callId!==x.callId || d.toolCall.rootCallId!==x.root || d.kind!==x.tool) return false
  x.finished=true
  x.check.seq=seq
  let live
  try { live=ctx.jobs.get(x.job,d.owner) } catch { /* unavailable => unknown */ }
  x.validExit=d.producerReported===true && d.cause==='producer' && d.status==='completed' &&
    live?.id===x.job && live.owner===d.owner && live.startedAt===d.startedAt &&
    live.status==='completed' && live.kind===x.tool && Number.isSafeInteger(live.exitCode)
  x.exitCode=x.validExit?live.exitCode:null
  settle(s,x)
  return true
}

export function checkResult(ctx,s,exec,result) {
  const x=s.checkCalls.get(exec.callId)
  if (!x || x.token!==exec.token || !available(s,x)) return false
  const v=result.value
  x.returned=v?.kind??'absent'
  x.invalid ||= result.isError!==false || typeof v?.cwd!=='string' || !isAbsolute(v.cwd) ||
    resolve(v.cwd)!==s.workspace || directory(ctx,s.agent)!==s.workspace ||
    (v.kind==='foreground' ? v.aborted!==false || v.timedOut!==false || v.signal!=null ||
      v.sandbox?.denied===true || v.sandbox?.runnerFailed===true || !Number.isSafeInteger(v.exitCode)
      : !['background','promoted'].includes(v.kind) || !x.job || v.jobId!==x.job)
  x.code=v?.exitCode
  settle(s,x)
  return true
}
