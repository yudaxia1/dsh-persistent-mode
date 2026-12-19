import test from 'node:test'
import assert from 'node:assert/strict'
import {writeSnapshot} from '../src/host/storage.mjs'

const failure=(code='EPERM',syscall='rename')=>Object.assign(new Error('write failed'),{code,syscall})

test('transient Windows rename locks retry only publication of the same metadata',async()=>{
  const snapshot=Object.freeze({requestId:'first',round:3})
  const delays=[]
  let attempts=0
  await writeSnapshot({async put(k,v){
    assert.equal(k,'session')
    assert.equal(v,snapshot)
    if (++attempts<4) throw failure(['EPERM','EBUSY','EACCES'][attempts-1])
  }},'session',snapshot,'win32',ms=>delays.push(ms))
  assert.deepEqual(delays,[4,8,16])
  assert.equal(attempts,4)
})

test('permanent errors and non-Windows writes do not loop or mask lost durability',async()=>{
  for (const [platform,e,expected] of [
    ['linux',failure(),1],['win32',failure('EPERM','open'),1],
    ['win32',failure('ENOSPC'),1],['win32',failure(),9],
  ]) {
    let n=0,ms=0
    const table={put(){n++;throw e}}
    await assert.rejects(writeSnapshot(table,'session',{},platform,v=>{ms+=v}),err=>err===e)
    assert.equal(n,expected)
    assert.ok(ms<500)
  }
})
