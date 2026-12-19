import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as yieldTurn} from 'node:timers/promises'
import {resolve} from 'node:path'
import {human,mockHost} from './fixture.mjs'
import {DEFAULTS,MEMBERS,validate} from '../src/shared.mjs'
import {runTitle} from '../src/client/session.mjs'

const file='test/fixture.mjs'
const claim={verdict:'pass',summary:'基于实际证据',evidence:'导入控制器',file,line:1}
const reply=(values={})=>({stopReason:'completed',structured:{...claim,
  criteria:[{name:'导入',expected:'是',actual:'是'}],requiredFixes:[],...values}})
const analysis=values=>({stopReason:'completed',structured:{...claim,suggestion:'',...values}})
const declined={stopReason:'aborted'}
const agentStep=(t,agent,signal)=>t.host.beforeStep({agent,step:1,signal,messages:[]},async()=>({kind:'enter'}))
const waitUntil=async fn=>{
  for (let i=0;i<60;i++) {if(fn()) return;await yieldTurn()}
  assert.fail('missing native lifecycle event')
}

// Isolated contract tests feed DSH tool receipts and lifecycle events directly.
// The separate team-flash integration test exercises real inference.
function harness() {
  const t=mockHost()
  const runs=[]
  const provider={continuable:true,inheritsParentContext:false,capabilities:{depthLimit:true,outputSchema:true}}
  t.ctx.workingDirectory.get=()=>process.cwd()
  t.ctx.tools.checkGuards=x=>t.host.guard(x)
  t.ctx.tools.getAll=()=>['read','glob','grep','write','subagent','structured_output'].map(name=>({name}))
  const service={
    getProvider:name=>name==='spawn'?provider:null,
    resolveMaxDepth:()=>1,capacityOf:()=>({running:0,limit:2}),
    async startActivation(spec) {
      const a=t.agent(spec.childId)
      a.session.header={origin:'subagent',parentSession:spec.parent.id,delegationDepth:1}
      const gate=Promise.withResolvers()
      const run={spec,a,gate,disposed:0}
      runs.push(run)
      a.ctx={tools:{restrict:filter=>{run.filter=filter}}}
      t.host.created(a)
      run.step=()=>agentStep(t,a,spec.signal)
      run.check=(name,args={},extra={})=>t.host.guard({agent:a,name,arguments:args,...extra})
      run.read=(path=file,lines=[{number:1,text:'import'}],advance=true)=>{
        const x={agent:a,name:'read',arguments:{file_path:path}}
        assert.equal(t.host.guard(x),undefined)
        t.host.onResult(x,{isError:false,value:{path:resolve(path),lines}})
        if (advance) void run.step()
      }
      run.finish=(result=reply())=>{
        t.event('assistant/message',{usage:{totalTokens:70,cacheReadTokens:12},message:{content:'private message'}},a)
        gate.resolve(result)
      }
      return {childId:a.id,result:gate.promise,dispose:async()=>{
        run.disposed++
        gate.resolve(declined)
        if (run.failDispose) throw new Error('unable to release')
      }}
    },
  }
  t.ctx.subagents=service
  let commits=0
  const complete=async(signal,options={})=>{
    const a=t.first
    const x={agent:a,signal,name:'update_goal',token:Symbol(),arguments:{
      action:'complete',goal_id:a.goal.id,revision:a.goal.revision,...options,
    }}
    return t.host.aroundTool(x,async()=>{commits++;t.change({phase:'complete',activation:'disarmed'});return {isError:false}})
  }
  const run=async(mode='review',options={})=>{
    await t.start({teamMode:mode,...options})
    t.round()
  }
  return Object.assign(t,{provider,service,runs,run,complete,commits:()=>commits,
    plan:signal=>agentStep(t,t.first,signal),prompt:()=>t.host.prompt({session:t.first.session}),
    child:async(i=0)=>{await waitUntil(()=>runs[i]);return runs[i]}})
}

test('new capability is optional, owner-selected, local-only and fails closed when unavailable',async()=>{
  assert.equal(DEFAULTS.teamMode,'off')
  const input={...DEFAULTS,requestId:'test'}
  for (const teamMode of ['fork','__proto__',0,null,{},true]) assert.throws(()=>validate('arm',{...input,teamMode}))
  for (const teamMode of ['review','team']) assert.throws(()=>validate('arm',{...input,teamMode,reportOnly:true}),/只读/)
  const old={...input}
  delete old.teamMode
  validate('arm',old)
  const t=harness()
  t.provider.inheritsParentContext=true
  await assert.rejects(t.run(),/独立子智能体/)
  t.provider.inheritsParentContext=false
  t.provider.capabilities.outputSchema=false
  await assert.rejects(t.run(),/独立子智能体/)
  t.provider.capabilities.outputSchema=true
  t.service.resolveMaxDepth=()=>0
  await assert.rejects(t.run(),/独立子智能体/)
  t.service.resolveMaxDepth=()=>1
  t.service.capacityOf=()=>({limit:2,running:1})
  await assert.rejects(t.run('team'),/名额/)
  t.ctx.workingDirectory.host=()=>({remote:true})
  await assert.rejects(t.run(),/本地项目/)
  await t.run('off')
  await t.plan()
  assert.equal((await t.status()).run.team,undefined)
  assert.equal(t.runs.length,0)
})

test('parallel analysts reach the lead once, fresh review has no prior output and opens the exact completion',async()=>{
  const t=harness()
  await t.run('team')
  const planning=t.plan()
  const a=await t.child(0),b=await t.child(1)
  assert.equal(runTitle(await t.status()),'并行分析中')
  assert.deepEqual(a.filter.deny,['write','subagent'])
  for (const c of [a,b]) {
    assert.equal(c.spec.provider,'spawn')
    assert.equal(c.spec.delivery,'caller')
    assert.equal(c.spec.maxDepth,1)
    assert.equal(c.spec.agentOptions,undefined)
    assert.equal((await c.step()).kind,'enter')
    c.read()
  }
  a.finish(analysis({summary:'Unique analysis',evidence:'safe sk-not-a-real-key'}))
  b.finish(analysis({summary:'Unique risk',verdict:'issues'}))
  await planning
  await t.plan()
  assert.equal(t.runs.length,2)
  assert.match(t.prompt(),/Unique analysis.*Unique risk/)
  assert.doesNotMatch(t.prompt(),/sk-not/)
  for (const name of ['subagent','send_message','subagent_fork','team_task_create']) assert.match(t.host.guard({agent:t.first,name}),/委派/)
  assert.match(a.check('write'),/结束/)
  assert.equal((await a.step()).kind,'reject')
  const p=t.complete()
  const reviewer=await t.child(2)
  assert.equal(runTitle(await t.status()),'独立审查中')
  assert.equal((await t.complete()).isError,true)
  assert.equal(t.runs.length,3)
  assert.equal(new Set(t.runs.map(x=>x.a.id)).size,3)
  assert.doesNotMatch(reviewer.spec.prompt[0].text,/Unique/)
  reviewer.read()
  reviewer.finish()
  assert.equal((await p).isError,false)
  const view=await t.status()
  assert.equal(runTitle(view),'已交付 · 审查通过')
  assert.equal(t.commits(),1)
  assert.equal(t.watchers.size,0)
  assert.ok(t.runs.every(x=>x.disposed===1))
  assert.equal(view.run.team.members[2].note.citation,file+':1')
  assert.deepEqual(view.run.team.members.map(m=>m.tokens),[70,70,70])
  assert.doesNotMatch(JSON.stringify(t.records.get(t.first.id)),/Unique|fixture|private message|导入控制器|sk-not|复查测试/)
})

test('strict checks precede review and a later workspace change invalidates both',async()=>{
  const t=harness()
  await t.run('review',{checks:['npmTest']})
  assert.match((await t.complete()).error.message,/严格验收/)
  assert.equal(t.runs.length,0)
  const s=t.host.restore(t.first)
  s.ensureWatch()
  Object.assign(s.record.checks[0],{state:'passed',revision:s.record.revision})
  const p=t.complete()
  const reviewer=await t.child()
  assert.match(reviewer.spec.prompt[0].text,/npm test/)
  for (const f of t.watchers) f(false)
  assert.equal((await p).isError,true)
  const r=(await t.status()).run
  assert.equal(r.checks[0].state,'stale')
  assert.equal(r.team.members[0].state,'stale')
  assert.equal(t.commits(),0)
})

test('issues go to lead with one fresh attempt, then pause without spending a third slot',async()=>{
  const t=harness()
  await t.run()
  await t.plan()
  assert.equal(t.runs.length,0)
  for(let i=0;i<2;i++){
    const p=t.complete()
    const c=await t.child(i)
    c.read()
    c.finish(reply({verdict:'issues',summary:'missing-case-'+i}))
    const result=await p
    assert.equal(result.isError,true)
    if (!i) {
      assert.match(result.error.message,/missing-case-0/)
      assert.match(t.prompt(),/missing-case-0/)
      assert.equal((await t.status()).run.pauseReason,null)
    } else assert.doesNotMatch(c.spec.prompt[0].text,/missing-case/)
  }
  assert.equal((await t.status()).run.pauseReason,'review')
  assert.equal(t.first.goal.phase,'paused')
  t.change({phase:'active',activation:'armed'})
  assert.equal((await t.complete()).isError,true)
  assert.equal(t.runs.length,2)
  assert.equal(t.commits(),0)
  assert.equal((await t.status()).run.team.problem,'limit')
})

test('an issue can be fixed and re-reviewed in a separate session',async()=>{
  const t=harness()
  await t.run()
  const first=t.complete()
  const a=await t.child()
  a.read()
  a.finish(reply({verdict:'issues'}))
  await first
  assert.equal(t.host.guard({agent:t.first,name:'edit'}),undefined)
  const second=t.complete()
  const b=await t.child(1)
  b.read()
  b.finish()
  assert.equal((await second).isError,false)
  assert.equal(t.commits(),1)
  assert.notEqual(a.a.id,b.a.id)
})

test('only structured verdicts grounded in actual read lines count, even if prose claims success',async()=>{
  for(const action of [
    c=>c.finish(reply()),
    c=>{c.read(file,undefined,false);c.finish()},
    c=>{c.read();c.finish(reply({line:2}))},
    c=>{c.read();c.finish(reply({file:'README.md'}))},
    c=>{c.read();c.finish(reply({evidence:' '}))},
    c=>{c.read();c.finish(reply({verdict:'uncertain'}))},
    c=>{c.read();c.finish(reply({extra:'injected'}))},
    c=>{c.read();c.finish(reply({criteria:[]}))},
    c=>{c.read();c.finish(reply({criteria:[{name:'sum',expected:'?',actual:'?'}]}))},
    c=>{c.read();c.finish(reply({requiredFixes:'invalid'}))},
    c=>{c.read();c.finish({...reply(),stopReason:'error'})},
    c=>{c.read();c.finish({stopReason:'completed',output:'pass'})},
    c=>{c.read();c.failDispose=true;c.finish()},
  ]){
    const t=harness()
    await t.run()
    const p=t.complete()
    action(await t.child())
    assert.equal((await p).isError,true)
    assert.equal((await t.status()).run.pauseReason,'review')
    assert.equal(t.commits(),0)
  }
})

test('child cannot execute a shell, access other projects, use nested tools, contact peers or claim pass after a denial',async()=>{
  const t=harness()
  await t.run()
  const p=t.complete()
  const c=await t.child()
  c.read()
  assert.equal(c.check('glob',{pattern:'*.md'}),undefined)
  assert.equal(c.check('grep',{pattern:'test',path:file}),undefined)
  assert.equal(c.check('structured_output',claim),undefined)
  for (const n of ['subagent','fork','send_message','job_kill','update_goal','pwsh','bash','write','apply_patch','run_code','web']) assert.ok(c.check(n))
  for (const path of ['../package.json','./.git/config','.env','./src','//evil/README.md','missing.json']) assert.ok(c.check('read',{file_path:path}))
  assert.ok(c.check('read',{file_path:file},{host:{}}))
  assert.ok(c.check('read',{file_path:file},{parent:{}}))
  assert.ok(c.check('grep',{pattern:'test'}))
  assert.ok(c.check('glob',{pattern:'../**'}))
  c.finish()
  assert.equal((await p).isError,true)
  assert.equal((await t.status()).run.team.members[0].state,'denied')
  assert.equal(t.commits(),0)
})

test('cancellation, time, user steering, workspace change, stop and unload invalidate late successes',async()=>{
  for (const cause of ['end','deadline','signal','restrict','edit','steer','disarm','storage','release','close']) {
    const t=harness()
    await t.run()
    const abort=new AbortController()
    const p=t.complete(abort.signal)
    const c=await t.child()
    c.read()
    if (cause==='signal') abort.abort()
    if (cause==='deadline') t.clock.advance(1800000)
    if (cause==='end'||cause==='restrict') await t.issue(cause,await t.keys())
    if (cause==='edit') t.change({objective:'new'})
    if (cause==='steer') {
      const message=human('请检查第二个文件')
      t.first.inbox.nextStep.push(message)
      t.host.steer({agent:t.first,message})
    }
    if (cause==='disarm') {
      const goal=t.ctx.goals.disarm(t.first)
      t.host.activation({sessionId:t.first.id,goal})
      await yieldTurn()
    }
    if (cause==='storage') {
      t.table.put=async()=>{throw new Error('disk full')}
      t.event('assistant/message',{})
      await yieldTurn()
    }
    if (cause==='release') t.host.release({agent:t.first})
    if (cause==='close') await t.host.close()
    c.finish()
    assert.equal((await p).isError,true,cause)
    assert.equal(c.disposed,1,cause)
    assert.equal(t.commits(),0,cause)
    if (cause==='restrict') {
      assert.equal((await t.status()).run.reportOnly,true)
      assert.match((await t.complete()).error.message,/只读/)
    }
  }
})

test('step and duration ceilings abort once and never interpret partial work as verified',async()=>{
  for (const state of ['timeout','limit']) {
    const t=harness()
    await t.run()
    const p=t.complete()
    const c=await t.child()
    if (state==='timeout') t.clock.advance(MEMBERS.seconds*1000)
    else {
      for (let i=0;i<MEMBERS.steps;i++) assert.equal((await c.step()).kind,'enter')
      assert.equal((await c.step()).kind,'reject')
    }
    assert.equal((await p).isError,true)
    assert.equal(c.disposed,1)
    assert.equal((await t.status()).run.team.members[0].state,state)
  }
})

test('explicit guard denials, unavailable capacity, failed startup and lost watcher cannot be bypassed',async()=>{
  for (const failure of ['denied','capacity','start','watch']) {
    const t=harness()
    await t.run()
    if (failure==='denied') t.ctx.tools.checkGuards=()=>({reason:'blocked by host'})
    if (failure==='capacity') t.service.capacityOf=()=>({running:1,limit:1})
    if (failure==='start') t.service.startActivation=async()=>{throw new Error('host refused')}
    if (failure==='watch') t.host.restore(t.first).ensureWatch=()=>false
    const r=await t.complete()
    assert.equal(r.isError,true)
    assert.equal(t.runs.length,0)
    assert.equal((await t.status()).run.pauseReason,'review')
    assert.equal(t.commits(),0)
  }
})

test('restart does not resume members or replenish a charged review slot',async()=>{
  const t=harness()
  await t.run()
  const first=t.complete()
  const c=await t.child()
  await t.restart()
  assert.equal((await first).isError,true)
  const restored=await t.status()
  assert.equal(restored.run.team.members[0].state,'stopped')
  assert.equal(restored.run.team.problem,'interrupted')
  assert.equal(restored.run.team.members[0].note,undefined)
  assert.equal(t.runs.length,1)
  assert.equal(c.disposed,1)
  assert.ok(t.host.guard({agent:c.a,name:'write'}))
})

test('a conflicting completion cannot use a verdict already being consumed by DSH',async()=>{
  const t=harness()
  await t.run()
  const native=Promise.withResolvers()
  let committing=false
  const g=t.first.goal
  const result=t.host.aroundTool({agent:t.first,name:'update_goal',
    arguments:{action:'complete',goal_id:g.id,revision:g.revision}},()=>{committing=true;return native.promise})
  const c=await t.child()
  c.read()
  c.finish()
  await waitUntil(()=>committing)
  assert.equal((await t.complete()).isError,true)
  assert.equal(t.runs.length,1)
  native.resolve({isError:true})
  assert.equal((await result).isError,true)
  assert.equal((await t.status()).run.team.members[0].state,'stale')
  assert.equal(t.commits(),0)
})

test('a passing label cannot override a single-cent mismatch or outstanding mandatory fixes',async()=>{
  for (const fields of [
    {criteria:[{name:'笔数',expected:'3',actual:'3'},{name:'金额',expected:'42.60',actual:'42.59'}]},
    {criteria:[{name:'编号',expected:'x'.repeat(110)+'A',actual:'x'.repeat(110)+'B'}]},
    {requiredFixes:['仍需修改']},
  ]) {
    const t=harness()
    await t.run()
    const p=t.complete()
    const c=await t.child()
    c.read()
    c.finish(reply(fields))
    const result=await p
    assert.equal(result.isError,true)
    assert.match(result.error.message,/冲突/)
    const m=(await t.status()).run.team.members[0]
    assert.equal(m.state,'issues')
    assert.equal(m.differences,fields.criteria?1:0)
    assert.equal(t.commits(),0)
    assert.doesNotMatch(JSON.stringify(t.records.get(t.first.id)),/42\.59|仍需修改|x{100}/)
  }
})

test('a resumed goal can be linked, current human adjustments reach the reviewer once without being stored',async()=>{
  const t=harness()
  const g=t.ctx.goals.create(t.first,{objective:'Please check this file',maxGoalRounds:3})
  await t.issue('link',{id:g.id,revision:g.revision,requestId:'attach',minutes:3,reportOnly:false,teamMode:'review'})
  const message=human('check-case-42')
  t.first.inbox.nextStep.push(message)
  t.host.steer({agent:t.first,message})
  t.event('user/message',message)
  const p=t.complete()
  const c=await t.child()
  assert.equal(c.spec.prompt[0].text.split('check-case-42').length,2)
  c.read()
  c.finish()
  await p
  assert.doesNotMatch(JSON.stringify(t.records.get(t.first.id)),/check-case-42/)
})
