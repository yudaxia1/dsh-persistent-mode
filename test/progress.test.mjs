import test from 'node:test'
import assert from 'node:assert/strict'
import {mockHost,human} from './fixture.mjs'
import {runTitle,waitTitle} from '../src/client/session.mjs'

let seq=0
function tool(t,name='read',args={file_path:'missing'},ok=false,error='not found') {
  const callId='call-'+ ++seq
  t.event('tool/call',{callId,name,arguments:JSON.stringify(args)})
  t.event('tool/result',{message:{isError:!ok,toolCallId:callId,content:[{type:'text',text:error}]}})
}
async function repeated() {
  const t=mockHost()
  await t.start()
  t.round(1)
  tool(t)
  tool(t)
  assert.equal((await t.status()).run.failures,1)
  t.rest()
  t.round(2)
  tool(t)
  assert.equal((await t.status()).run.failures,2)
  assert.match(runTitle(await t.status()),/连续失败/)
  t.rest()
  t.round(3)
  return t
}
test('warn at two, pause the exact goal on the third failed automatic round and reset on resume',async()=>{
  const t=await repeated()
  tool(t)
  await Promise.resolve()
  const {goal,run}=await t.status()
  assert.equal(run.failures,3)
  assert.equal(run.pauseReason,'repeat')
  assert.equal(goal.phase,'paused')
  assert.ok(t.host.guard({agent:t.first,name:'write'}))
  assert.equal(t.effects.filter(([e])=>e==='paused').length,1)
  t.rest()
  t.change({phase:'active',activation:'armed'})
  assert.equal((await t.status()).run.failures,0)
  assert.equal(t.host.guard({agent:t.first,name:'write'}),undefined)
})
test('new information, user steering or a changed error cannot trigger a stale pause',async()=>{
  for (const what of ['different message','different call','new info','steer']) {
    const t=await repeated()
    if (what==='different message') tool(t,'read',undefined,false,'access denied')
    if (what==='different call') tool(t,'read',{file_path:'other'})
    if (what==='new info') {tool(t,'write',{},true);tool(t)}
    if (what==='steer') {t.event('user/message',human('请重新试一次'));tool(t)}
    assert.equal((await t.status()).run.failures,1)
    assert.equal(t.first.goal.phase,'active')
    await t.host.close()
  }
})
test('native nonzero shell results count even when DSH reports isError=false',async()=>{
  const t=mockHost()
  await t.start()
  for(let round=1;round<=3;round++){
    t.round(round)
    const callId='shell'+round
    t.event('tool/call',{callId,name:'pwsh',arguments:JSON.stringify({command:'npm test',description:'attempt '+round})})
    t.host.onResult({agent:t.first,name:'pwsh',callId},{isError:false,value:{kind:'foreground',exitCode:2,stderr:{text:'failed'}}})
    t.event('tool/result',{message:{toolCallId:callId,isError:false}})
    await Promise.resolve()
    t.rest()
  }
  assert.equal(t.first.goal.phase,'paused')
  const {run}=await t.status()
  assert.deepEqual(run.evidence.map(e=>e.ok),[false,false,false])
  assert.equal(run.failedTool,'pwsh')
})
test('stale pause callback cannot pause a replacement',async()=>{
  const t=await repeated()
  tool(t)
  t.change({id:'replacement',activation:'armed'})
  await Promise.resolve()
  assert.equal(t.first.goal.phase,'active')
  assert.equal((await t.status()).run.end,'replaced')
})
test('a separate human turn also breaks the earlier automatic failure sequence',async()=>{
  const t=await repeated()
  t.rest()
  t.event('user/message',human('补充新的检查条件'))
  assert.equal((await t.status()).run.failures,0)
})
function waiting(t,name='wait_agent',args={timeout_ms:30000}) {
  const callId='wait-'+ ++seq
  const ac=new AbortController()
  const exec={agent:t.first,name,callId,arguments:args,signal:ac.signal}
  t.event('tool/call',{name,callId,arguments:JSON.stringify(args)})
  let finish
  const p=t.host.aroundTool(exec,()=>new Promise(resolve=>{
    finish=()=>resolve('native')
    exec.signal.addEventListener('abort',()=>resolve('interrupted'),{once:true})
  }))
  return {p,finish,exec,ac,callId}
}
test('wake ends only this timer, consumes no inbox message and restores the caller signal',async()=>{
  const t=mockHost()
  await t.start()
  t.round()
  const w=waiting(t)
  const view=await t.status(), detail=view.run.waits[0]
  assert.equal(detail.until-detail.start,30000)
  assert.match(waitTitle(detail,view.now),/30 秒后复查/)
  assert.equal(view.run.waits.length,1)
  const key={...await t.keys(),waitId:detail.id}
  t.first.inbox.nextTurn.push(human('later'))
  await t.issue('wake',key)
  assert.equal(await w.p,'interrupted')
  assert.equal(w.exec.signal,w.ac.signal)
  assert.equal(w.ac.signal.aborted,false)
  assert.equal(t.first.inbox.nextTurn.length,1)
  t.event('tool/result',{message:{toolCallId:w.callId,isError:true}})
  const run=(await t.status()).run
  assert.equal(run.waits.length,0)
  assert.equal(run.evidence[0].manualWake,true)
  assert.equal(run.failures,0)
  const next=waiting(t)
  await assert.rejects(t.issue('wake',key),/等待已结束/)
  next.finish()
  assert.equal(await next.p,'native')
})
test('stopping, pausing, time limits and unloading all release waits without killing jobs',async()=>{
  for (const how of ['stop','pause','timeout','dispose','unload','abort','only']) {
    const t=mockHost()
    await t.start({minutes:1})
    t.round()
    const job={id:'job-1',owner:t.first.id,status:'running',kind:'build',startedAt:t.clock.now()}
    t.jobs.set(job.id,job)
    const w=waiting(t,'job_output',{job_id:job.id,wait:true,timeout_ms:500000})
    const detail=(await t.status()).run.waits[0]
    assert.equal(detail.until-detail.start,60000)
    if (how==='stop') await t.issue('end',await t.keys())
    if (how==='pause') t.change({phase:'paused',activation:'disarmed'})
    if (how==='timeout') t.clock.advance(60000)
    if (how==='dispose') t.host.release({agent:t.first})
    if (how==='unload') await t.host.close()
    if (how==='abort') w.ac.abort()
    if (how==='only') await t.issue('restrict',await t.keys())
    assert.equal(await w.p,'interrupted')
    assert.equal(job.status,'running')
    assert.equal(t.effects.filter(([e])=>e==='kill').length,0)
  }
})
test('old records remain readable without granting strict mode or claiming new observations',async()=>{
  const t=mockHost()
  await t.start()
  await t.host.close()
  const r=t.records.get(t.first.id)
  for(const k of ['denied','checks','steps','tokens','cacheRead','pauseReason','failures','failedTool']) delete r[k]
  await t.restart()
  const {run}=await t.status()
  assert.deepEqual(run.checks,[])
  assert.equal(run.steps,0)
  assert.equal(run.pauseReason,null)
})
test('usage records contain only aggregate counts and no raw replies',async()=>{
  const t=mockHost()
  await t.start()
  t.round()
  t.event('assistant/message',{message:{text:'private'},usage:{totalTokens:42,cacheReadTokens:27}})
  t.event('assistant/message',{usage:{totalTokens:8}})
  const {run}=await t.status()
  assert.deepEqual([run.steps,run.tokens,run.cacheRead],[2,50,27])
  assert.equal(JSON.stringify(run).includes('private'),false)
})
