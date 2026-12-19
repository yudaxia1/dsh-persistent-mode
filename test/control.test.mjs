import test from 'node:test'
import assert from 'node:assert/strict'
import {mockHost,human} from './fixture.mjs'
import {jobOutcome,runTitle} from '../src/client/session.mjs'

test('exactly one native creation, no loop, retry does not create a second goal',async()=>{
  const t=mockHost()
  const [first,duplicate]=await Promise.allSettled([t.start(),t.start()])
  assert.equal(first.status,'fulfilled')
  assert.equal(duplicate.status,'rejected')
  const {goal,run}=await t.start()
  assert.equal(goal.maxGoalRounds,8)
  assert.equal(run.deadline-run.start,30*60000)
  assert.deepEqual(t.effects,[['create','session-A']])
  assert.equal(t.timers.size,1)
  await assert.rejects(t.start({requestId:'another'}),/已有持续任务/)
  await t.host.close()
  assert.equal(t.timers.size,0)
  assert.equal(t.first.goal.activation,'disarmed')
})

test('ordinary, inactive and unrelated sessions are untouched',async()=>{
  const t=mockHost(), other=t.agent('session-B')
  assert.equal((await t.status()).run,null)
  assert.equal(t.host.prompt({session:t.first.session}),'')
  await t.start({reportOnly:true})
  assert.equal(t.host.guard({agent:other,name:'write'}),undefined)
  assert.equal(t.host.guard({name:'write'}),undefined)
  assert.equal(t.host.prompt({session:other.session}),'')
  await assert.rejects(t.issue('end',await t.keys(),other),/已变化/)
  assert.equal((await t.status(other)).goal,null)
  assert.equal(t.records.size,1)
})

test('existing paused goal requires explicit linkage, preserving phase, cap and rounds',async()=>{
  const t=mockHost()
  t.ctx.goals.create(t.first,{objective:'existing',maxGoalRounds:11})
  t.change({phase:'paused',activation:'disarmed',roundsStarted:4})
  await assert.rejects(t.start(),/已有目标/)
  const details={id:t.first.goal.id,revision:1,requestId:'link1',minutes:30,reportOnly:true}
  await assert.rejects(t.issue('link',details),/已变化/)
  const {goal,run}=await t.issue('link',{...details,revision:2})
  assert.deepEqual([goal.phase,goal.activation,run.round,run.cap],['paused','disarmed',4,11])
  assert.equal(t.first.goal.objective,'existing')
  assert.equal(t.host.prompt({session:t.first.session}),'')
  assert.equal(t.effects.length,2)
})

test('stale revision, stale timer and a replaced goal cannot control current work',async()=>{
  const t=mockHost()
  await t.start({minutes:1})
  const keys=await t.keys()
  const oldTimeout=[...t.timers.values()][0].fn
  t.change({objective:'updated'})
  await assert.rejects(t.issue('end',keys),/已变化/)
  t.change({phase:'complete',activation:'disarmed'})
  await t.start({requestId:'request-2',minutes:2})
  t.clock.advance(60000)
  oldTimeout()
  assert.equal((await t.status()).goal.activation,'armed')
  await assert.rejects(t.issue('end',keys),/已变化/)
  assert.equal(t.timers.size,1)
})

test('the first reached time limit blocks idle work, extension does not rearm or silently replay',async()=>{
  const t=mockHost()
  await t.start({minutes:1})
  t.clock.advance(59999)
  assert.equal((await t.status()).goal.activation,'armed')
  t.clock.advance(1)
  assert.equal((await t.status()).goal.reason,'time-limit')
  assert.equal(runTitle(await t.status()),'时间已到')
  const old=await t.keys()
  const {run,goal}=await t.issue('extend',{...old,minutes:2})
  assert.equal(goal.activation,'disarmed')
  assert.equal(run.deadline,t.clock.now()+120000)
  assert.notEqual(run.runId,old.runId)
  await assert.rejects(t.issue('extend',{...old,minutes:2}),/已变化/)
  t.change({phase:'active',activation:'armed'})
  assert.equal((await t.status()).run.expired,false)
})

test('user pause consumes time and an expired resume preserves queued human input',async()=>{
  const t=mockHost()
  await t.start({minutes:1})
  t.clock.advance(25000)
  t.change({phase:'paused',activation:'disarmed'})
  t.clock.advance(35000)
  assert.equal((await t.status()).goal.phase,'paused')
  const g=t.change({phase:'active',activation:'armed'})
  const pending=human('不要丢掉我')
  const result=await t.host.beforeStep({agent:t.first,messages:[pending,{
    source:{kind:'goal',goalId:g.id,revision:g.revision,round:1},
  }]},()=>assert.fail('advanced expired goal'))
  assert.equal(result.kind,'reject')
  assert.deepEqual(t.first.inbox.nextStep,[pending])
  assert.equal(t.first.goal.activation,'disarmed')
})

test('time cap pauses an active goal turn but only disarms during unrelated human work',async()=>{
  const t=mockHost()
  const b=t.agent('session-B')
  await t.start({minutes:1})
  await t.start({minutes:1},b)
  t.round()
  b.status='running'
  t.clock.advance(60000)
  assert.equal(t.first.goal.phase,'paused')
  assert.equal(b.goal.phase,'active')
  assert.equal(b.goal.activation,'disarmed')
  assert.match(t.host.guard({agent:t.first,name:'write'}),/已停止/)
  assert.equal(t.host.guard({agent:b,name:'write'}),undefined)
})

test('restart retains deadline and restriction but never grants authority or replays a wake',async()=>{
  const t=mockHost()
  const {run}=await t.start({reportOnly:true})
  t.clock.advance(62000)
  await t.restart()
  const restored=await t.status()
  assert.equal(restored.run.deadline,run.deadline)
  assert.equal(restored.run.reportOnly,true)
  assert.equal(runTitle(restored),'待手动恢复')
  assert.equal(t.effects.filter(x=>x[0]==='create').length,1)
  assert.equal(t.host.prompt({session:t.first.session}),'')
  t.change({phase:'active',activation:'armed'})
  assert.match(t.host.prompt({session:t.first.session}),/禁止修改文件/)
})

test('terminating a goal does not kill a job and killing requires the exact owner, identity and start time',async()=>{
  const t=mockHost()
  await t.start()
  t.round()
  const job={id:'test-job',kind:'build',owner:t.first.id,status:'running',startedAt:t.clock.now()}
  t.jobs.set(job.id,job)
  t.event('job/registered',{...job,jobId:job.id,label:'sensitive'})
  const {run,goal}=await t.issue('end',await t.keys())
  assert.equal(run.end,'ended')
  assert.equal(goal.phase,'paused')
  assert.equal(job.status,'running')
  const key={...await t.keys(),jobId:job.id}
  job.owner='session-B'
  await assert.rejects(t.issue('kill',key),/归属/)
  job.owner=t.first.id
  job.startedAt+=1
  await assert.rejects(t.issue('kill',key),/归属/)
  job.startedAt-=1
  assert.equal((await t.issue('kill',key)).run.jobs[0].state,'stopping')
  await assert.rejects(t.issue('kill',key),/归属/)
  t.event('job/settled',{...job,jobId:job.id,status:'killed'})
  t.jobs.clear()
  assert.equal((await t.status()).run.jobs[0].state,'killed')
  assert.equal(t.effects.filter(([a])=>a==='kill').length,1)
})

test('a completed Job with nonzero exit is a failed check, even after model completion',async()=>{
  const t=mockHost()
  await t.start()
  t.round()
  const job={id:'job-A',kind:'build',owner:t.first.id,status:'running',startedAt:t.clock.now()}
  t.jobs.set(job.id,job)
  t.event('job/registered',{...job,jobId:job.id})
  Object.assign(job,{status:'completed',exitCode:7})
  t.event('job/settled',{...job,jobId:job.id})
  t.change({phase:'complete',activation:'disarmed'})
  t.rest()
  t.jobs.clear()
  assert.match(jobOutcome((await t.status()).run.jobs[0]),/未通过.*7/)
  assert.equal(t.timers.size,0)
  assert.equal(t.host.guard({agent:t.first,name:'write'}),undefined)
})

test('only a standalone notice on the first step of a stopped, owned job is quiet',async()=>{
  const t=mockHost()
  await t.start()
  t.round()
  const job={id:'job-B',kind:'build',owner:t.first.id,status:'running',startedAt:t.clock.now()}
  t.jobs.set(job.id,job)
  t.event('job/registered',{...job,jobId:job.id})
  t.rest()
  const notice={source:{kind:'tool-jobs',form:'notice'},content:[{type:'text',text:'background job job-B (build: test) finished'}]}
  const dispatch=(messages,step=1)=>t.host.beforeStep({agent:t.first,messages,step},()=>Promise.resolve('delegated'))
  assert.equal(await dispatch([notice]),'delegated')
  t.change({phase:'paused',activation:'disarmed'})
  job.status='completed'
  assert.deepEqual(await dispatch([notice]),{kind:'enter',messages:[]})
  assert.equal(await dispatch([notice,human('next')]),'delegated')
  assert.equal(await dispatch([notice],2),'delegated')
  assert.equal(await dispatch([human(notice.content[0].text)]),'delegated')
  assert.equal(await dispatch([{...notice,content:[{type:'text',text:'background job job-BB finished'}]}]),'delegated')
  job.owner='other'
  assert.equal(await dispatch([notice]),'delegated')
})

test('only explicit human steering shrinks tool access, including nested or late calls',async()=>{
  const t=mockHost()
  await t.start()
  t.round()
  const input=human('先只读，不要改文件。')
  t.first.inbox.nextTurn=[input]
  t.host.steer({agent:t.first,message:input})
  assert.equal((await t.status()).run.reportOnly,false)
  t.event('user/message',{...input,source:{kind:'runtime-context'}})
  assert.equal((await t.status()).run.reportOnly,false)
  t.first.inbox.nextStep=[input]
  t.host.steer({agent:t.first,message:input})
  t.event('user/message',input)
  assert.equal((await t.status()).run.adjusted,1)
  assert.match(t.host.prompt({session:t.first.session}),/禁止修改文件/)
  t.rest()
  t.round(2)
  const check=(name,args)=>t.host.guard({agent:t.first,name,arguments:args})
  for(const name of ['bash','pwsh','write','edit','agent','other','job_kill','create_goal']) assert.match(check(name),/只读/)
  for(const name of ['get_goal','read','grep','glob','job_list','job_output']) assert.equal(check(name),undefined)
  assert.match(check('update_goal',{goal_id:t.first.goal.id,action:'edit'}),/只读/)
  assert.equal(check('update_goal',{goal_id:t.first.goal.id,action:'complete'}),undefined)
  t.change({phase:'complete',activation:'disarmed'})
  assert.match(check('write'),/只读/)
  t.rest()
  assert.equal(check('write'),undefined)
})

test('steering a waiting job and settling it just before timeout records once, without another wake',async()=>{
  const t=mockHost()
  await t.start({minutes:1})
  t.round()
  const job={id:'wait-1',owner:t.first.id,kind:'test',startedAt:t.clock.now(),status:'running'}
  t.jobs.set(job.id,job)
  t.event('job/registered',{...job,jobId:job.id})
  t.event('tool/call',{callId:'w',name:'job_output',arguments:JSON.stringify({job_id:job.id,wait:true})})
  assert.equal(runTitle(await t.status()),'等待后台任务')
  t.clock.advance(59999)
  const input=human('先只读，不要改文件。')
  t.first.inbox.nextStep.push(input)
  t.host.steer({agent:t.first,message:input})
  assert.match(t.host.guard({agent:t.first,name:'edit'}),/只读/)
  t.event('user/message',t.first.inbox.nextStep.shift())
  Object.assign(job,{status:'completed',exitCode:0})
  t.event('job/settled',{...job,jobId:job.id})
  const result={message:{toolCallId:'w',isError:false}}
  t.event('tool/result',result)
  t.event('tool/result',result)
  t.change({phase:'complete',activation:'disarmed'})
  t.rest()
  t.clock.advance(1000)
  const {run}=await t.status()
  assert.equal(run.end,'complete')
  assert.equal(run.adjusted,1)
  assert.equal(run.reportOnly,true)
  assert.equal(run.waiting,null)
  assert.equal(run.evidence.length,1)
  assert.equal(run.jobs.length,1)
  assert.equal(jobOutcome(run.jobs[0]),'通过 · 退出码 0')
  assert.deepEqual(t.effects,[['create',t.first.id],['complete',t.first.id]])
  assert.equal(t.timers.size+t.first.inbox.nextStep.length+t.first.inbox.nextTurn.length,0)
})

test('proof metadata is bounded, omits raw payloads, detects exact repeated failures only',async()=>{
  const t=mockHost()
  await t.start({objective:'sensitive objective'})
  function call(n,ok) {
    t.event('tool/call',{callId:'call-'+n,name:'build',arguments:'sensitive command'})
    t.event('tool/result',{message:{toolCallId:'call-'+n,isError:!ok,content:['sensitive output']}})
  }
  t.round()
  call(1,false)
  call(2,false)
  assert.equal((await t.status()).run.repeated,false)
  t.rest()
  t.round(2)
  call(3,false)
  assert.equal((await t.status()).run.repeated,true)
  for(let n=4;n<=22;n++)call(n,true)
  const {run}=await t.status()
  assert.equal(run.evidence.length,12)
  assert.equal(run.repeated,false)
  await t.host.close()
  assert.equal(JSON.stringify(t.records.get(t.first.id)).includes('sensitive'),false)
})

test('unavailable durability and unspecified write failures fail closed without retrying',async()=>{
  for (const kind of ['put','flush','unacknowledged']) {
    const t=mockHost()
    const fail=async()=>{throw new Error('private stack')}
    if (kind==='put') t.table.put=fail
    else t.ctx.sessions.flush=kind==='flush'?fail:async()=>false
    await assert.rejects(t.start(),/保存未获确认/)
    assert.equal(t.first.goal.activation,'disarmed')
    assert.equal((await t.status()).run.unsaved,true)
    await t.host.close()
    assert.equal(t.timers.size,0)
  }
})

test('cannot attach to busy input, missing tools, stale agents, or subagents',async()=>{
  const t=mockHost()
  t.first.inbox.nextTurn=[human('in queue')]
  await assert.rejects(t.start(),/排队消息/)
  t.first.inbox.nextTurn=[]
  t.ctx.tools.get=()=>undefined
  await assert.rejects(t.start(),/缺少/)
  t.first.session.header.origin='subagent'
  await assert.rejects(t.start(),/标准会话/)
  t.ctx.agents.clear()
  await assert.rejects(t.start(),/标准会话/)
  assert.equal(t.effects.length,0)
})
