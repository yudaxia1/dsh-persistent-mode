import {randomUUID} from 'node:crypto'
import {ensure, requestsReportOnly, validate, MAX} from '../shared.mjs'
import {getJob, guidance, isHuman, noticeJobId, observe, openJob, readJob, reportGuard, resetFailures, toolOutcome, wantsReport} from './events.mjs'
import {checkJob, checkResult, closeWatch, directory, initChecks, invalidate, names, newChecks, pendingChecks, startCheck, watchProject} from './acceptance.mjs'
import {cancelWaits, wake, withWait} from './wait.mjs'
import {createTeamService,newTeam} from './team.mjs'
import {writeSnapshot} from './storage.mjs'

const ref = g => ({id:g.id,revision:g.revision})
const active = g => g?.phase === 'active' && g.activation === 'armed'
const stopped = '保存未获确认，已请求停止自动推进。请核对原生目标，勿重复提交。'
const changed = '任务已变化，请刷新状态后重试。'
const timeout = {code:'time-limit',message:'持续模式已到截止时间。可在详情中延时，然后手动恢复目标。'}

export function controller(ctx, table, clock = {now:Date.now, set:setTimeout, clear:clearTimeout}) {
  const states = new Map()
  const armed = new WeakMap()
  const warnings = new WeakMap()
  const reportFallback = new WeakSet()
  const busy = new Set()
  const writes = new Map()
  let disposed = false
  const current = agent => {
    const s = states.get(agent?.id)
    return s?.agent === agent ? s : undefined
  }
  const live = s => !disposed && current(s.agent) === s && ctx.agents.get(s.agent.id) === s.agent
  const owned = (s,g) => s && !s.record.end && s.record.goalId === g?.id
  const expired = s => s.record.deadline <= clock.now()
  const team=createTeamService({ctx,clock,live,expired,persist,pauseFor})

  function unschedule(s) {
    if (s.timer != null) clock.clear(s.timer)
    s.timer = null
  }
  function stop(s, why) {
    // A host pause aborts the live turn. Never abort an unrelated human turn.
    const g = ctx.goals.get(s.agent)
    if (!owned(s,g) || !active(g)) return
    team.cancel(s)
    cancelWaits(s)
    if (s.agent.status === 'running' && !s.inRound) ctx.goals.disarm(s.agent)
    else if (why === 'time' && s.agent.status === 'idle') ctx.goals.block(s.agent,ref(g),timeout)
    else ctx.goals.pause(s.agent,ref(g))
  }
  function unsafe(s) {
    s.unsaved = true
    team.cancel(s)
    cancelWaits(s)
    closeWatch(s)
    if (!s.record.end) invalidate(s)
    unschedule(s)
    if (live(s)) {
      try { stop(s,'storage') } catch {
        try {
          if (owned(s,ctx.goals.get(s.agent))) ctx.goals.disarm(s.agent)
        } catch { /* stale agent, cannot mutate a replacement */ }
      }
    }
  }

  // Clone before enqueueing. A slow storage backend must not persist a later
  // mutable record under an earlier event, nor complete an old write last.
  function persist(s) {
    if (disposed || !live(s)) return Promise.resolve(false)
    const key = s.agent.id
    const snapshot = structuredClone(s.record)
    const pending = (writes.get(key) ?? Promise.resolve()).then(()=>writeSnapshot(table,key,snapshot))
      .then(()=>true,()=>{ unsafe(s); return false })
    writes.set(key,pending)
    pending.finally(()=>{if (writes.get(key) === pending) writes.delete(key)})
    return pending
  }
  async function checkpoint(s) {
    try {
      const saved = await Promise.all([persist(s),ctx.sessions.flush(s.agent.session)])
      if (!saved.every(Boolean)) unsafe(s)
    } catch { unsafe(s) }
    return !s.unsaved
  }
  function schedule(s) {
    unschedule(s)
    if (s.record.end || !live(s)) return
    const wait = s.record.deadline - clock.now()
    const check = () => {
      s.timer = null
      if (!live(s) || s.record.end) return
      if (!s.unsaved && !expired(s)) return schedule(s)
      try { stop(s,s.unsaved?'storage':'time') } catch { unsafe(s) }
    }
    s.timer = clock.set(check,s.unsaved ? 0 : Math.max(0,wait))
    s.timer?.unref?.()
  }
  function bind(agent,record) {
    const prev = states.get(agent.id)
    if (prev) {unschedule(prev);cancelWaits(prev);closeWatch(prev);team.cancel(prev)}
    const retired = prev?.agent===agent ? prev.retired : new Map()
    if (prev?.agent===agent) {
      for (const j of prev.record.jobs) if (openJob(j.state)) retired.set(j.id,j)
      while (retired.size>48) retired.delete(retired.keys().next().value)
    }
    record={checks:[],pauseReason:null,denied:0,failedTool:null,failures:0,steps:0,tokens:0,cacheRead:0,...record}
    const s = {agent,record,retired,waiting:null,inRound:false,calls:new Map(),timer:null,unsaved:false,
      waits:new Map(),manualWakes:new Set()}
    team.init(s)
    initChecks(s,ctx,clock.watch??watchProject,dirty=>{
      if (team.cancel(s,'changed',true) || dirty) void persist(s)
    })
    states.set(agent.id,s)
    return s
  }
  function finish(s,reason) {
    if (!s.record.end) {
      if (reason!=='complete' || s.batch) team.cancel(s)
      for (const c of s.record.checks) if (c.state==='running') c.state='unknown'
      s.checkCalls.clear()
      s.checkJobs.clear()
      s.record.end = reason
      s.record.stoppedAt = clock.now()
      cancelWaits(s)
      closeWatch(s)
      unschedule(s)
    }
  }
  function reconcile(s, g) {
    if (s.record.end) return
    const r = s.record
    if (g?.id !== r.goalId) finish(s,g?'replaced':'cleared')
    else {
      if (g.revision!==r.revision && g.phase!=='complete') {
        team.cancel(s)
        invalidate(s)
        cancelWaits(s)
        if (active(g)) {
          r.pauseReason=null
          r.denied=0
          s.lastDenial=null
          resetFailures(s)
        }
      }
      r.revision = g.revision
      r.cap = g.maxGoalRounds
      r.round = g.roundsStarted
      if (g.phase === 'complete') finish(s,'complete')
      if (!active(g)) {cancelWaits(s);closeWatch(s)}
    }
  }
  function restore(agent) {
    if (disposed || current(agent)) return current(agent)
    const r = table.get(agent.id)
    if (!r) return
    const s = bind(agent,structuredClone(r))
    // Offline edits and work done by an old process cannot be revalidated.
    if (!s.record.end) {
      invalidate(s)
      if (s.record.pauseReason!=='repeat') resetFailures(s)
    }
    // Reconcile only against a live goal. Never create, arm or resume on load.
    const g = ctx.goals.get(agent)
    reconcile(s,g)
    schedule(s)
    return s
  }
  function created(agent) {
    if (!team.created(agent)) restore(agent)
  }
  function snapshot(agent) {
    const s = current(agent)
    const g = ctx.goals.get(agent)
    const goal = g ? {
      ...ref(g),phase:g.phase,activation:g.activation,roundsStarted:g.roundsStarted,maxGoalRounds:g.maxGoalRounds,
      reason:g.blockedReason?.code ?? null,
    } : null
    const r = s?.record
    const run = r ? {
      ...r,...team.view(s),jobs:r.jobs.map(j=>readJob(ctx,agent.id,j)),unsaved:s.unsaved,
      waiting:s.waiting?.kind ?? null,waits:Array.from(s.waits.values(),w=>w.view),
      activity:s.calls.values().next().value?.name??null,
      workspaceChanged:!!(r.checks.length || r.team) && !r.end && !s.workspace,
      expired:!r.end && expired(s),
    } : null
    return structuredClone({goal,run,armed:armed.get(agent)??null,warning:warnings.get(agent)??null,now:clock.now(),running:agent.status==='running'})
  }
  function begin(agent,goal,input,initialId) {
    const start=clock.now()
    const readOnly=input.reportOnly || requestsReportOnly(goal.objective)
    const bound=bind(agent,{
      requestId:input.requestId,runId:randomUUID(),goalId:goal.id,revision:goal.revision,
      start,deadline:start+input.minutes*60000,
      reportOnly:readOnly,...newTeam(readOnly?'off':input.teamMode),
      round:goal.roundsStarted,cap:goal.maxGoalRounds,end:null,stoppedAt:null,
      evidence:[],jobs:[],repeated:false,adjusted:0,checks:newChecks(input.checks),
    })
    bound.inRound=Boolean(initialId)
    bound.initialId=initialId
    schedule(bound)
    bound.ready=checkpoint(bound)
    return bound.ready
  }
  // DSH claims the original input before assembling its prompt. Bind at that
  // edge, never edit the draft, synthesize a message, or hijack a slash command.
  function claimed({agent,message}) {
    const input=armed.get(agent)
    if (!input || disposed || ctx.agents.get(agent.id)!==agent ||
        message.source?.kind!=='user' || message.source.principal || !message.source.rpcId) return
    const objective=message.content.filter(p=>p.type==='text').map(p=>p.text).join('\n').trim()
    if (/^\/[a-z][\w-]*(?=\s|$)/i.test(objective)) return
    armed.delete(agent)
    // The owner has already sent the native message. If binding fails, keep
    // any explicit tool restriction until that ordinary turn has ended.
    const fail=why=>{
      if (input.reportOnly) reportFallback.add(agent)
      warnings.set(agent,why+(input.reportOnly?' 本轮保留只读限制。':' 本轮按普通对话处理。'))
    }
    const g=ctx.goals.get(agent)
    if (!objective || objective.length>MAX.objective || (g && g.phase!=='complete')) {
      fail(!objective?'未启动持续模式，请为附件补充文字目标。':
        objective.length>MAX.objective?'未启动持续模式，目标最多 '+MAX.objective+' 个字符。':'未启动持续模式，已有目标不能覆盖。')
      return
    }
    let goal
    try {
      goal=ctx.goals.create(agent,{objective,maxGoalRounds:input.rounds})
      return begin(agent,goal,input,message.id)
    } catch {
      if (goal && ctx.goals.get(agent)?.id===goal.id) ctx.goals.disarm(agent)
      fail('原生目标无法启动，请检查目标状态。')
    }
  }
  async function execute(sessionId,action,input) {
    validate(action,input)
    ensure(!disposed,'插件已停止。')
    const write = action !== 'status'
    if (write) {
      ensure(!busy.has(sessionId),'本会话正在处理另一项操作，请稍后检查状态。')
      busy.add(sessionId)
    }
    try {
      const {agent} = await ctx.sessionController.resolveAgent(sessionId)
      ensure(!disposed && agent && agent.id === sessionId && agent.session.id === sessionId &&
        ctx.agents.get(agent.id) === agent && agent.session.header?.origin !== 'subagent','请在当前标准会话中使用持续模式。')
      const s = restore(agent)
      if (!write) return snapshot(agent)
      const g = ctx.goals.get(agent)
      if (action==='unarm') {
        ensure(armed.get(agent)?.requestId===input.requestId,changed)
        armed.delete(agent)
        return snapshot(agent)
      }
      if (action === 'arm' || action === 'link') {
        if (s?.record.requestId === input.requestId) return snapshot(agent)
        ensure(!owned(s,g),'本会话已有持续任务，请先查看它的进度。')
        ensure(ctx.tools.get('get_goal',agent) && ctx.tools.get('update_goal',agent) &&
               ctx.tools.get('job_output',agent),'当前会话缺少原生目标或后台任务工具。')
        team.validate(agent,input.teamMode)
        if (input.checks?.length) {
          ensure(directory(ctx,agent) && (ctx.tools.get('pwsh',agent)||ctx.tools.get('bash',agent)),
            '严格验收需要本地项目目录和 DSH 原生 PowerShell 或 Bash。')
        }
        warnings.delete(agent)
        if (action === 'arm') {
          ensure(!armed.has(agent) || armed.get(agent).requestId===input.requestId,changed)
          ensure(!g || g.phase === 'complete','当前已有目标。请关联原目标，或先从原生目标栏清除它。')
          ensure(agent.status === 'idle' && !agent.inbox.nextTurn.length && !agent.inbox.nextStep.length,
            '请等本轮及排队消息处理完再开始。')
          armed.set(agent,structuredClone(input))
        } else {
          ensure(g && g.id === input.id && g.revision === input.revision && g.phase !== 'complete',changed)
          ensure(agent.status === 'idle','请先暂停原目标，等当前轮次结束后再关联。')
          armed.delete(agent)
          ensure(await begin(agent,g,input),stopped)
        }
        return snapshot(agent)
      }
      ensure(s && s.record.runId === input.runId && g?.id === input.id &&
             g.revision === input.revision && s.record.goalId === g.id,changed)
      const r = s.record
      if (action === 'kill') {
        const job = r.jobs.find(j=>j.id === input.jobId)
        ensure(job && getJob(ctx,sessionId,job)?.status === 'running','后台任务已结束、不可见或归属已变化。')
        ctx.jobs.kill(job.id,sessionId,'用户在持续模式中请求终止此后台任务')
        return snapshot(agent)
      }
      ensure(owned(s,g),changed)
      if (action==='wake') {
        ensure(active(g) && !expired(s) && !s.unsaved && wake(s,input.waitId),'等待已结束，请查看最新进度。')
        return snapshot(agent)
      }
      if (action === 'end') {
        stop(s,'end')
        finish(s,'ended')
      } else if (action === 'restrict') {
        r.reportOnly = true
        team.cancel(s,'readonly')
        cancelWaits(s)
      } else if (action === 'extend') {
        ensure(expired(s) && !active(g) && !s.unsaved,'仅可给已到时且停止推进的任务增加时间。')
        r.deadline = clock.now() + input.minutes*60000
        r.runId = randomUUID()
        invalidate(s)
        schedule(s)
      }
      ensure(await checkpoint(s),stopped)
      return snapshot(agent)
    } finally {
      if (write) busy.delete(sessionId)
    }
  }

  function changedGoal({agent}) {
    if (armed.has(agent) && ctx.goals.get(agent)?.phase!=='complete') armed.delete(agent)
    const s = current(agent)
    if (!s || s.record.end) return
    reconcile(s,ctx.goals.get(agent))
    schedule(s)
    void persist(s)
  }
  function activation({sessionId,goal}) {
    const s=states.get(sessionId)
    // A driver error can disarm without a durable goal/change. A normal
    // completion emits this edge first, so wait for its revision to settle.
    if (!s || goal?.activation!=='disarmed' || !owned(s,goal)) return
    queueMicrotask(()=>{
      if (!live(s)) return
      const g=ctx.goals.get(s.agent)
      if (!owned(s,g) || g.phase!=='active' || active(g) || g.revision!==goal.revision) return
      const interrupted=team.cancel(s)
      cancelWaits(s)
      closeWatch(s)
      if (invalidate(s) || interrupted) void persist(s)
    })
  }
  function sessionEvent(session,event) {
    team.event(session,event)
    if (event.type==='turn/end') {
      const agent=ctx.agents.get(session.id)
      if (agent?.session===session) reportFallback.delete(agent)
    }
    const s = states.get(session.id)
    if (!s || s.agent.session !== session) return
    if (event.type==='user/message' && isHuman(event.data) && event.data.id!==s.initialId && !s.record.reportOnly) {
      team.steer(s,event.data)
    }
    let changed=observe(ctx,s,event)
    if (event.type==='job/registered'||event.type==='job/settled') changed=checkJob(ctx,s,event)||changed
    if (!s.record.end && event.type==='workspace-root/change' && directory(ctx,s.agent)!==s.workspace) {
      closeWatch(s)
      s.workspace=null
      team.cancel(s,'workspace')
      if (s.record.team) changed=true
      changed=invalidate(s)||changed
    }
    if (changed) {
      if (s.record.failures>=3 && !s.record.pauseReason && s.inRound) pauseFor(s,'repeat')
      void persist(s)
    }
  }
  function steer({agent,message}) {
    const s = current(agent)
    if (!s || s.record.end || !isHuman(message) || !agent.inbox.nextStep.some(m=>m.id===message.id)) return
    team.steer(s,message)
    if (!s.record.reportOnly && wantsReport(message)) {
      s.record.reportOnly = true
      team.cancel(s,'readonly')
      cancelWaits(s)
      void persist(s)
    }
  }
  async function beforeStep({agent,messages,step,signal}, next) {
    const member=team.step(agent)
    if (member!==undefined) return member?next():{kind:'reject'}
    const s = restore(agent)
    if (!s) return next()
    // DSH can open a separate turn for an uncollected Job even after the
    // Goal has stopped. A first step with no messages costs no model call.
    // DSH retains unlogged inline output for job_output on manual recovery.
    // A mixed batch, unknown format or unrelated Job always follows DSH.
    if (step===1 && messages.length && messages.every(message=>{
      const id = noticeJobId(message)
      if (!id) return false
      const retired = s.retired.get(id)
      const job = retired ?? s.record.jobs.find(j=>j.id===id)
      if (!job || !getJob(ctx,agent.id,job)) return false
      return retired || s.record.end || expired(s) || s.unsaved || !active(ctx.goals.get(agent))
    })) return {kind:'enter',messages:[]}
    if (s.record.end) return next()
    if (s.record.pauseReason && s.inRound && !messages.some(m=>m.source?.kind==='user')) return {kind:'reject'}
    if (s.initialId && messages.some(m=>m.id===s.initialId)) {
      if (!await s.ready || !live(s)) return {kind:'reject'}
    }
    if (s.inRound && (expired(s) || s.unsaved)) {
      stop(s,s.unsaved?'storage':'time')
      return {kind:'reject'}
    }
    const msg = messages.find(m=>m.source.kind==='goal' && m.source.goalId===s.record.goalId && m.source.round>0)
    if (msg) {
      if (s.ready) await s.ready
      if (!live(s)) return {kind:'reject'}
      const goal = ctx.goals.get(agent)
      if (!owned(s,goal) || !active(goal) || goal.revision !== msg.source.revision) return next()
      if (expired(s) || s.unsaved) {
        stop(s,s.unsaved?'storage':'time')
        // Keep unrelated user input in DSH's own queue when refusing our round.
        for (const m of [...messages].reverse()) {
          if (m.source.kind !== 'goal' && ![...agent.inbox.nextTurn,...agent.inbox.nextStep].some(x=>x.id===m.id))
            agent.inbox.prepend('next-step',m)
        }
        return {kind:'reject'}
      }
    }
    if (messages.some(wantsReport) && !s.record.reportOnly) {
      s.record.reportOnly = true
      team.cancel(s,'readonly')
      await persist(s)
    }
    if (s.record.team && (s.inRound || msg) && !s.record.reportOnly) {
      if (s.ready && !await s.ready) return {kind:'reject'}
      await team.analyze(s,signal)
      if (signal?.aborted || !live(s) || s.unsaved || s.record.end || expired(s) || s.record.pauseReason)
        return {kind:'reject'}
    }
    return next()
  }
  function pauseFor(s,reason) {
    const g=ctx.goals.get(s.agent)
    if (!live(s) || !owned(s,g) || !active(g) || s.record.pauseReason) return
    s.record.pauseReason=reason
    cancelWaits(s)
    // Session event observers may be inside a log append. Defer the native
    // mutation, fence it to the precise attempt, and block dispatch meanwhile.
    const key=s.record.runId
    queueMicrotask(()=>{
      if (!live(s) || key!==s.record.runId || s.record.pauseReason!==reason) return
      const current=ctx.goals.get(s.agent)
      if (!owned(s,current) || !active(current) || current.revision!==g.revision) return
      try {ctx.goals.pause(s.agent,ref(g))} catch {unsafe(s)}
    })
  }

  function completion(s,g,exec) {
    if (!s.record.checks.length || exec.name!=='update_goal' || exec.arguments?.action!=='complete' ||
        exec.arguments.goal_id!==g.id || exec.arguments.revision!==g.revision) return
    if (s.workspace!==directory(ctx,s.agent) || !s.unwatch) invalidate(s)
    const missing=pendingChecks(s.record)
    if (!missing.length) return
    const id=exec.token??exec.callId??exec
    if (s.lastDenial!==id && active(g) && !s.record.pauseReason) {
      s.lastDenial=id
      s.record.denied++
      if (s.record.denied>=2 || s.record.reportOnly) pauseFor(s,'verification')
      void persist(s)
    }
    return '严格验收尚未通过 '+names(missing)+'。'+(s.record.pauseReason?
      '持续任务已暂停，请等待用户处理。':'请在预算内修正并核对指定检查。再次未达标就提交完成会暂停任务。')
  }
  function guard(exec) {
    if (reportFallback.has(exec.agent)) return reportGuard(exec.name,exec.arguments,null)
    const s = current(exec.agent)
    const denial=team.guard(exec,s && (!s.record.end || s.inRound)?s:null)
    if (denial) return denial
    if (!s || (s.record.end && !s.inRound)) return
    const g = ctx.goals.get(exec.agent)
    if (g?.id !== s.record.goalId) return
    // Model completion is guarded in human turns too. Direct native user
    // controls are unaffected. A stale revision remains DSH's decision.
    if (!s.record.end && exec.name==='update_goal' && exec.arguments?.action==='complete') {
      const reason=completion(s,g,exec)
      if (reason) return reason
    }
    if (!s.inRound && !active(g)) return
    if (s.unsaved || expired(s) || s.record.end === 'ended') return '本次持续任务已停止，不能发起新的操作。'
    if (s.record.end==='complete' && (s.record.checks.length || s.record.team) && s.inRound &&
        !['get_goal','read','grep','glob','list','job_list','job_output'].includes(exec.name))
      return '本次验收已经结束，不能继续修改验收结果。请汇报结论。'
    if (s.record.pauseReason && s.inRound) return '持续任务已暂停，请等待用户处理。'
    if (s.record.reportOnly) return reportGuard(exec.name,exec.arguments,g.id)
  }
  async function aroundTool(exec,next) {
    const s=current(exec.agent)
    if (!s || s.record.end) return next()
    const g=ctx.goals.get(exec.agent)
    if (!owned(s,g)) return next()
    // Check once more after any asynchronous admission or intervening siblings.
    const denial=guard(exec)
    if (denial) return {isError:true,error:{message:denial},content:[{type:'text',text:denial}]}
    if (!active(g)) return next()
    if (s.record.team && exec.name==='update_goal' && exec.arguments?.action==='complete') {
      if (s.committing) {
        const message='已有审查通过的完成请求正在提交。'
        return {isError:true,error:{message},content:[{type:'text',text:message}]}
      }
      const reason=await team.review(s,g,exec) || guard(exec)
      const now=ctx.goals.get(s.agent)
      const last=s.record.team.members.at(-1)
      if (reason || !live(s) || !owned(s,now) || !active(now) || g.revision!==now.revision ||
          exec.signal?.aborted || !s.unwatch || last?.role!=='review' || last.state!=='pass') {
        const message=reason||'审查结果已过期，请按最新目标重新核验。'
        return {isError:true,error:{message},content:[{type:'text',text:message}]}
      }
      // A reviewed completion consumes this verdict. If the native tool
      // declines the commit, a later request must obtain a fresh verdict.
      s.committing=true
      try {return await next()}
      finally {
        s.committing=false
        if (live(s) && !s.record.end && team.cancel(s,'changed',true)) void persist(s)
      }
    }
    if (startCheck(ctx,s,exec)) void persist(s)
    return withWait(ctx,s,exec,next,clock.now)
  }
  function onResult(exec,result) {
    team.result(exec,result)
    const s=current(exec.agent)
    if (!s || s.record.end) return
    toolOutcome(s,exec,result)
    if (checkResult(ctx,s,exec,result)) void persist(s)
  }
  function prompt({session}) {
    const s = states.get(session?.id)
    if (!s || s.agent.session !== session || s.record.end || s.unsaved || expired(s)) return ''
    const g = ctx.goals.get(s.agent)
    return owned(s,g) && active(g) ? guidance(s.record)+team.guidance(s) : ''
  }
  function release({agent}) {
    armed.delete(agent)
    reportFallback.delete(agent)
    warnings.delete(agent)
    const s = current(agent)
    if (s) {
      team.cancel(s)
      unschedule(s)
      cancelWaits(s)
      closeWatch(s)
      states.delete(agent.id)
    }
  }
  async function close() {
    disposed = true
    for (const s of states.values()) {
      team.cancel(s)
      unschedule(s)
      cancelWaits(s)
      closeWatch(s)
      try {
        if (ctx.agents.get(s.agent.id) === s.agent && owned(s,ctx.goals.get(s.agent))) ctx.goals.disarm(s.agent)
      } catch { /* host already disposed */ }
    }
    states.clear()
    await team.drain()
    await Promise.all(writes.values())
  }
  return {execute,created,restore,claimed,changedGoal,activation,sessionEvent,steer,beforeStep,guard,aroundTool,onResult,prompt,release,close}
}
