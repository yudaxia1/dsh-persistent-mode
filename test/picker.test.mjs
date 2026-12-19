import test from 'node:test'
import assert from 'node:assert/strict'
import {mockHost} from './fixture.mjs'
import {effortState,selectionFor} from '../src/client/effort.mjs'
import {DEFAULTS,MAX} from '../src/shared.mjs'

const opts={...DEFAULTS,requestId:'first'}
const message=(text,id='prompt')=>({source:{kind:'user',rpcId:'web-owner'},id,content:[{type:'text',text}]})
test('the picker only arms a session, lossless edits and disarming create no goal or run',async()=>{
  const t=mockHost()
  const view=await t.issue('arm',opts)
  assert.deepEqual(view.armed,opts)
  assert.equal(view.goal,null)
  assert.equal(view.run,null)
  assert.equal(t.timers.size,0)
  assert.equal(t.records.size,0)
  await t.issue('arm',{...opts,minutes:65,reportOnly:true})
  assert.equal((await t.status()).armed.minutes,65)
  await assert.rejects(t.issue('unarm',{requestId:'stale'}),/已变化/)
  await assert.rejects(t.issue('arm',{...opts,requestId:'stale'}),/已变化/)
  await t.issue('unarm',{requestId:opts.requestId})
  assert.equal((await t.status()).armed,null)
  t.host.claimed({agent:t.first,message:message('普通聊天')})
  assert.equal(t.effects.length,0)
})
test('only the original web prompt creates a goal, once, without inserting a second message',async()=>{
  const t=mockHost(),other=t.agent('different')
  await t.issue('arm',opts)
  for(const source of [{kind:'user'},{kind:'user',rpcId:'r',principal:'remote'},
    {kind:'goal'},{kind:'runtime-context'},{kind:'tool-jobs',form:'notice'}]) {
    t.host.claimed({agent:t.first,message:{...message('ignore'),source}})
  }
  t.host.claimed({agent:other,message:message('another session')})
  t.host.claimed({agent:t.first,message:message('/goal show')})
  assert.ok((await t.status()).armed)
  const msg=message('/docs/check.txt 请检查')
  const original=structuredClone(msg)
  assert.ok(await t.host.claimed({agent:t.first,message:msg}))
  t.event('user/message',msg)
  t.host.claimed({agent:t.first,message:msg})
  assert.deepEqual(msg,original)
  assert.equal(t.first.goal.objective,msg.content[0].text)
  assert.equal(t.first.inbox.nextTurn.length+t.first.inbox.nextStep.length,0)
  const view=await t.status()
  assert.equal(view.armed,null)
  assert.equal(view.run.adjusted,0)
  assert.equal(view.run.round,0)
  assert.equal(t.effects.length,1)
  assert.ok(!JSON.stringify(t.records.get(t.first.id)).includes('check.txt'))
})
test('invalid or unbindable input cannot silently lift the requested read-only guard',async()=>{
  for(const value of ['', 'x'.repeat(MAX.objective+1), 'native failure']) {
    const t=mockHost()
    if(value==='native failure') t.ctx.goals.create=()=>{throw new Error('internal')}
    await t.issue('arm',{...opts,reportOnly:true})
    t.host.claimed({agent:t.first,message:message(value)})
    assert.equal((await t.status()).run,null)
    assert.match((await t.status()).warning,/只报告/)
    assert.match(t.host.guard({agent:t.first,name:'bash'}),/只报告/)
    assert.match(t.host.guard({agent:t.first,name:'update_goal',arguments:{goal_id:null,action:'complete'}}),/只报告/)
    t.rest()
    assert.equal(t.host.guard({agent:t.first,name:'bash'}),undefined)
  }
})
test('a new native goal or a restarted host invalidates the pending switch',async()=>{
  const t=mockHost()
  await t.issue('arm',opts)
  await t.restart()
  assert.equal((await t.status()).armed,null)
  await t.issue('arm',opts)
  t.ctx.goals.create(t.first,{objective:'existing',maxGoalRounds:9})
  assert.equal((await t.status()).armed,null)
  t.host.claimed({agent:t.first,message:message('different')})
  assert.equal(t.first.goal.objective,'existing')
})
test('the effort slider preserves model IDs and native defaults, and hides unavailable levels',()=>{
  const efforts=['off','low','high','max'].map(id=>({id,name:id.toUpperCase()}))
  const state=(provider,defaultEffort,reasoningEffort)=>({
    current:{provider,model:'flash',reasoningEffort},
    groups:[{id:provider,models:[{id:'flash',reasoning:{efforts,defaultEffort}}]}],
  })
  const ds=state('deepseek-official','high')
  const view=effortState(ds)
  assert.deepEqual(view.choices.map(e=>e.id),['low','high','max'])
  assert.equal(view.title,'HIGH')
  assert.equal(view.index,1)
  assert.equal(effortState(state('deepseek-official','off')).choices.length,4)
  assert.equal(effortState(state('deepseek-account','high','off')).index,-1)
  assert.equal(effortState(state('other',undefined)).choices[0].name,'默认')
  assert.deepEqual(selectionFor(ds.current,'max'),{provider:'deepseek-official',model:'flash',reasoningEffort:'max'})
  assert.deepEqual(selectionFor(ds.current,undefined),{provider:'deepseek-official',model:'flash'})
  assert.equal(effortState({groups:[],current:null}).hasEffort,false)
})
