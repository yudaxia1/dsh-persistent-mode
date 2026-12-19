import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,writeFile,unlink,rmdir} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {watchProject} from '../src/host/acceptance.mjs'
import {mockHost} from './fixture.mjs'
import {runTitle,checkSummary} from '../src/client/session.mjs'
import {CHECKS,DEFAULTS,validate} from '../src/shared.mjs'

const begin=async(checks=['npmTest'])=>{
  const t=mockHost()
  await t.start({checks})
  t.round()
  return t
}
let id=0
const exec=(t,name,args={})=>{
  const callId='c'+ ++id
  return {agent:t.first,callId,rootCallId:callId,token:Symbol(),name,arguments:args,signal:new AbortController().signal}
}
const complete=t=>exec(t,'update_goal',{action:'complete',goal_id:t.first.goal.id,revision:t.first.goal.revision})
const outcome=async t=>(await t.status()).run.checks[0]

async function command(t,options={}) {
  const {name='pwsh',command='npm test',code=0,background=false,owner=t.first.id,kind=name,
    label=command,producer=true,remote=false,cause='producer',cwd=t.workspace,workdir,agentResult=true}=options
  const execution=exec(t,name,{command,workdir,run_in_background:background})
  if(remote)execution.host={id:'external'}
  const {callId,rootCallId}=execution
  const jobId='j'+id
  const base={jobId,kind,owner,label,startedAt:t.clock.now(),toolCall:{callId:options.otherCall?'different':callId,rootCallId}}
  const job={...base,id:jobId,status:'running'}
  const finish=()=>{
    Object.assign(job,{exitCode:code,status:'completed'})
    t.event('job/settled',{...base,status:'completed',cause,producerReported:producer})
  }
  const response={isError:!agentResult,value:background?{kind:'background',cwd,jobId}:
    {kind:'foreground',exitCode:options.returnCode??code,cwd,timedOut:false,aborted:false,signal:null}}
  t.event('tool/call',{name,callId,arguments:JSON.stringify(execution.arguments)})
  await t.host.aroundTool(execution,async()=>{
    t.jobs.set(jobId,job)
    t.event('job/registered',base)
    if (!background)finish()
    return response
  })
  t.host.onResult(execution,response)
  t.event('tool/result',{message:{toolCallId:callId,isError:response.isError}})
  return {finish,base,execution,job}
}

test('strict setup accepts only unique preset IDs and does not mix with report-only',async()=>{
  const arm=checks=>validate('arm',{...DEFAULTS,checks,requestId:'a'})
  arm([])
  arm(['npmTest','npmCheck','pytest'])
  for (const bad of [null,'npmTest',['npmTest','npmTest'],['constructor'],['__proto__'],['npm test'],['npmTest','npmCheck','pytest','nodeTest']]) {
    assert.throws(()=>arm(bad))
  }
  const t=mockHost()
  await assert.rejects(t.start({checks:['npmTest'],reportOnly:true}),/只报告/)
  t.ctx.workingDirectory.host=()=>({id:'remote'})
  await assert.rejects(t.start({checks:['npmTest']}),/本地项目/)
})
test('failed command and model claim never constitute a pass; correct rerun unlocks completion',async()=>{
  const t=await begin()
  await command(t,{code:7})
  assert.equal((await outcome(t)).state,'failed')
  const reject=complete(t)
  assert.match(t.host.guard(reject),/npm test/)
  assert.match(t.host.guard(reject),/npm test/)
  assert.equal((await t.status()).run.denied,1)
  await command(t,{name:'bash'})
  assert.equal((await outcome(t)).state,'passed')
  assert.equal((await outcome(t)).attempts,2)
  assert.equal(t.host.guard(complete(t)),undefined)
  t.change({phase:'complete',activation:'disarmed'})
  assert.equal(t.watchers.size,0)
  assert.match(t.host.guard(exec(t,'write')),/已经结束/)
  t.rest()
  assert.equal(t.host.guard(exec(t,'write')),undefined)
  assert.equal(runTitle(await t.status()),'已交付 · 验收通过')
  assert.ok(!JSON.stringify(t.records.get(t.first.id)).includes('npm test'))
  assert.ok(!JSON.stringify(t.records.get(t.first.id)).includes('example-project'))
})
test('strict completion accepts each selected check only once and requires all',async()=>{
  const t=await begin(['npmTest','npmLint','nodeTest'])
  await command(t)
  await command(t,{command:CHECKS.nodeTest})
  assert.equal(checkSummary((await t.status()).run),'2/3 项通过')
  assert.match(t.host.guard(complete(t)),/npm run lint/)
  await command(t,{command:CHECKS.npmLint})
  assert.equal(t.host.guard(complete(t)),undefined)
  assert.equal(checkSummary((await t.status()).run),'验收通过')
})
test('foreign, mismatched or unverifiable results fail closed',async()=>{
  for (const opts of [
    {owner:'elsewhere'},{command:'npm test && echo yes'},{workdir:'../other'},{kind:'bash'},
    {remote:true},{otherCall:true},{label:'npm run build'},{producer:false},{cause:'kill'},
    {cwd:'../bad'},{returnCode:3},{code:null},{agentResult:false},
  ]) {
    const t=await begin()
    await command(t,opts)
    assert.notEqual((await outcome(t)).state,'passed',JSON.stringify(opts))
    assert.match(t.host.guard(complete(t)),/严格验收/)
    await t.host.close()
  }
})
test('second completion denial pauses exactly once until explicit resume',async()=>{
  const t=await begin()
  t.host.guard(complete(t))
  const stale=complete(t)
  stale.arguments.revision++
  t.host.guard(stale)
  assert.equal((await t.status()).run.denied,1)
  t.host.guard(complete(t))
  await Promise.resolve()
  assert.equal(t.first.goal.phase,'paused')
  assert.equal((await t.status()).run.pauseReason,'verification')
  assert.equal(t.effects.filter(([k])=>k==='paused').length,1)
  assert.equal(t.host.guard(complete(t))?.includes('暂停'),true)
  assert.deepEqual(await t.host.beforeStep({agent:t.first,step:2,messages:[]},()=>true),{kind:'reject'})
  t.rest()
  t.change({phase:'active',activation:'armed'})
  t.round(2)
  assert.equal((await t.status()).run.denied,0)
  assert.equal((await t.status()).run.pauseReason,null)
  await command(t)
  assert.equal(t.host.guard(complete(t)),undefined)
})
test('manual stop stays available without falsely marking a check passed',async()=>{
  const t=await begin()
  t.host.guard(complete(t))
  await t.issue('end',await t.keys())
  const {run}=await t.status()
  assert.equal(run.end,'ended')
  assert.equal(run.checks[0].state,'missing')
})
test('report-only during strict work blocks new commands and stops on the first unverified claim',async()=>{
  const t=await begin()
  await t.issue('restrict',await t.keys())
  assert.match(t.host.guard(exec(t,'pwsh',{command:'npm test'})),/只报告/)
  assert.match(t.host.guard(complete(t)),/暂停/)
  await Promise.resolve()
  assert.equal(t.first.goal.phase,'paused')
  assert.doesNotMatch(t.host.prompt({session:t.first.session}),/执行以下/)
})
test('workspace edits, failed watchers, untracked shell tools and restarts expire prior evidence',async()=>{
  for (const scenario of ['file','watch-error','write','command','restart','revision','directory']) {
    const t=await begin()
    await command(t)
    assert.equal((await outcome(t)).state,'passed')
    if(scenario==='file'||scenario==='watch-error') [...t.watchers][0](scenario==='watch-error')
    if(scenario==='write') await t.host.aroundTool(exec(t,'write'),async()=>({isError:false}))
    if(scenario==='command') await command(t,{command:'echo hello'})
    if(scenario==='restart') await t.restart()
    if(scenario==='revision') t.change({objective:'adjusted'})
    if(scenario==='directory') {
      t.ctx.workingDirectory.get=()=>t.workspace+'-2'
      t.event('workspace-root/change',{cwd:t.workspace+'-2'})
    }
    assert.equal((await outcome(t)).state,'stale',scenario)
    assert.match(t.host.guard(complete(t)),/严格验收/)
    await t.host.close()
    assert.equal(t.watchers.size,0)
  }
})
test('background completion is tied to the original attempt and only settles once',async()=>{
  const t=await begin()
  const first=await command(t,{background:true})
  assert.equal((await outcome(t)).state,'running')
  ;[...t.watchers][0](false)
  first.finish()
  assert.equal((await outcome(t)).state,'stale')
  const second=await command(t,{background:true})
  first.finish()
  assert.equal((await outcome(t)).state,'running')
  second.finish()
  assert.equal((await outcome(t)).state,'passed')
  second.job.exitCode=12
  second.finish()
  assert.equal((await outcome(t)).jobId,second.job.id)
  assert.equal((await outcome(t)).exitCode,0)
})
test('plain tasks never open a watcher or acquire a strict gate',async()=>{
  const t=await begin([])
  await command(t,{code:1})
  assert.equal(t.host.guard(complete(t)),undefined)
  assert.equal(t.watchers.size,0)
})
test('a real edit in a nested source directory notifies the local watcher',async()=>{
  const root=await mkdtemp(join(tmpdir(),'dsh-check-'))
  const dir=join(root,'src'),file=join(dir,'index.mjs')
  await mkdir(dir)
  await writeFile(file,'export const v = 1')
  let finish,timer
  const change=new Promise((resolve,reject)=>{
    finish=resolve
    timer=setTimeout(()=>reject(new Error('No workspace notification')),4000)
  })
  const close=watchProject(root,finish)
  try {
    await writeFile(file,'export const v = 2')
    assert.equal(await change,false)
  } finally {
    clearTimeout(timer)
    close()
    await unlink(file)
    await rmdir(dir)
    await rmdir(root)
  }
})
test('an unavailable workspace monitor is never assumed to be valid',async()=>{
  const t=mockHost()
  t.clock.watch=()=>{throw new Error('unsupported')}
  await t.start({checks:['npmTest']})
  t.round()
  await command(t)
  assert.equal((await outcome(t)).state,'unknown')
  assert.match(t.host.guard(complete(t)),/严格验收/)
})
test('disarm without a phase change retires monitoring, while a normal completion retains proof',async()=>{
  for(const completeNow of [true,false]) {
    const t=await begin()
    await command(t)
    const g=t.ctx.goals.disarm(t.first)
    t.host.activation({sessionId:t.first.id,goal:g})
    if (completeNow) t.change({phase:'complete'})
    await Promise.resolve()
    assert.equal(t.watchers.size,0)
    assert.equal((await outcome(t)).state,completeNow?'passed':'stale')
  }
})
