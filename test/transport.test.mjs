import test from 'node:test'
import assert from 'node:assert/strict'
import {validate,requestsReportOnly,DEFAULTS,ENDPOINT,ControlError} from '../src/shared.mjs'
import {duration,jobOutcome,makeModel,shouldRefresh} from '../src/client/session.mjs'
import {handle} from '../src/host/rpc.mjs'

const start={...DEFAULTS,requestId:'request-1'}
test('completion still refreshes while DSH is recording its final reply',()=>{
  const run={end:'complete',jobs:[]}
  assert.equal(shouldRefresh({run,running:true}),true)
  assert.equal(shouldRefresh({run,running:false}),false)
  assert.equal(shouldRefresh({run:{...run,jobs:[{state:'running'}]},running:false}),true)
  assert.equal(shouldRefresh({run:null,running:true}),false)
})
const payload={action:'arm',sessionId:'session-A',input:start}
const envelope={type:'client-request',method:ENDPOINT,rpcId:'call-1',payload}
const request=(message=envelope,type='application/json; charset=UTF-8')=>
  new Request('http://localhost/api/'+ENDPOINT,{method:'POST',headers:{'content-type':type},body:JSON.stringify(message)})
test('strict input rejects overflows, fractional caps, unknown keys and invalid references',()=>{
  validate('arm',start)
  for (const patch of [{minutes:0},{minutes:721},{minutes:NaN},{minutes:1.5},{rounds:0},{rounds:257},{rounds:'1'},{objective:'\n'},{objective:'A'.repeat(12001)},{requestId:'../b'},{reportOnly:0},{sessionId:'session-B'}]) {
    assert.throws(()=>validate('arm',{...start,...patch}),ControlError)
  }
  for(const name of ['constructor','toString','__proto__','resume','pause','shutdown']) assert.throws(()=>validate(name,{}),ControlError)
  assert.throws(()=>validate('status',null),ControlError)
})

test('route checks envelope, content type, byte limit and request method before dispatch', async()=>{
  const fail=()=>assert.fail('should not dispatch')
  assert.equal((await handle(new Request('http://localhost'),fail)).status,405)
  assert.equal((await handle(request(envelope,'text/plain'),fail)).status,415)
  assert.equal((await handle(request({...envelope,method:'wrong'}),fail)).status,400)
  assert.equal((await handle(request({...envelope,rpcId:1}),fail)).status,400)
  assert.equal((await handle(request({extra:'文'.repeat(30000)}),fail)).status,413)
  const response=await handle(request(),(a,b,c)=>({a,b,c}))
  assert.equal(response.headers.get('cache-control'),'no-store')
  assert.deepEqual(await response.json(),{type:'server-response',rpcId:'call-1',result:{ok:true,value:{a:'session-A',b:'arm',c:start}}})
})

test('never disclose private host exceptions through the API',async()=>{
  const response=await handle(request(),()=>{throw new Error('PRIVATE')})
  const {result}=await response.json()
  assert.equal(result.ok,false)
  assert.doesNotMatch(result.error.message,/PRIVATE/)
  const bad=await handle(request({...envelope,payload:{...payload,sessionId:'../X'}}),()=>assert.fail())
  assert.equal((await bad.json()).result.ok,false)
})

test('the recognizer only takes constrained, short requests, not quotations or retractions',()=>{
  for (const text of ['先只报告，不要改文件。','只报告，不修改','请只读模式','只报告','仅报告，禁止写入任何文件'])
    assert.equal(requestsReportOnly(text),true,text)
  for (const text of ['不要只报告','“只报告”','帮我写测试，输入只报告','只报告和修改文件','检索 只报告 不修改','不只是只读'])
    assert.equal(requestsReportOnly(text),false,text)
})
test('unverified outcomes cannot be misrepresented as passing checks',()=>{
  assert.equal(jobOutcome({state:'unknown'}),'未确认')
  assert.equal(jobOutcome({state:'completed',exitCode:null}),'已完成 · 无退出码')
  assert.equal(jobOutcome({state:'failed',exitCode:0}),'未通过')
  assert.equal(jobOutcome({state:'killed'}),'已终止')
})

test('centered duration counter handles long tasks and clock skew',()=>{
  assert.equal(duration(-1),'00:00')
  assert.equal(duration(65000),'01:05')
  assert.equal(duration(3600000),'1:00:00')
  assert.equal(duration(12*3600000+5*60000+6000),'12:05:06')
})

test('a late status observation cannot overwrite a successful start',async()=>{
  let resolve,tries=0
  const binding={sessionId:'s',ctx:{}}
  const input={focus(){}}
  const ctx={sessions:{binding:()=>binding},conversation:{input:{for:()=>input}},
    connection:{rpc:{call:async(_,method,p)=>{
      assert.equal(method,ENDPOINT)
      if(p.action==='status')return new Promise(r=>{resolve=r})
      tries++
      return {ok:true,value:{run:{goalId:'fresh'}}}
    }}}}
  const model=makeModel(ctx,binding)
  const poll=model.refresh()
  await model.arm()
  resolve({ok:true,value:{run:null}})
  await poll
  assert.equal(model.snapshot().data.run.goalId,'fresh')
  ctx.sessions.binding=()=>null
  await assert.rejects(model.arm(),/切换/)
  assert.equal(tries,1)
})
