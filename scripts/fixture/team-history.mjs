// Only boolean audit findings leave this helper. Raw DSH session logs stay local.
import assert from 'node:assert/strict'
import {globSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {zstdDecompressSync} from 'node:zlib'

export function verifyHistory(tmp,proof) {
  const logs=globSync('home/sessions/**/*.zstd',{cwd:tmp}).map(f=>{
    const events=zstdDecompressSync(readFileSync(join(tmp,f))).toString().trim().split('\n').map(JSON.parse)
    return {header:events[0],events,replies:events.filter(e=>e.type==='assistant/message')}
  })
  const parents=logs.filter(x=>!x.header.parentSession && x.replies.length)
  assert.equal(parents.length,1)
  const parent=parents[0]
  const children=logs.filter(x=>x.header.parentSession && x.replies.length)
  assert.equal(children.length,proof.localSpawns)
  assert.equal(new Set(children.map(x=>x.header.id)).size,children.length)
  assert.equal(parent.replies.length,proof.parentSteps)
  const reviewerIds=children.filter(x=>x.header.id.startsWith('pl-review-'))
  assert.equal(reviewerIds.length,proof.members.filter(m=>m.role==='review').length)
  for (const child of children) {
    assert.equal(child.header.origin,'subagent')
    assert.equal(child.header.parentSession,parent.header.id)
    assert.equal(child.header.delegationDepth,1)
    assert.equal(child.events.filter(e=>e.type==='turn/end').at(-1)?.data.reason.kind,'completed')
    assert.ok(child.events.some(e=>e.type==='tool/call' && e.data.name==='structured_output'))
  }
  const hasBriefing=log=>log.events.some(e=>e.type==='user/message' && JSON.stringify(e.data).includes('成员结果仅为'))
  assert.ok(reviewerIds.every(x=>!hasBriefing(x)))
  assert.equal(parent.events.filter(e=>e.type==='turn/end').at(-1)?.data.reason.kind,'completed')
  const text=parent.replies.at(-1)?.data.message.content.filter(b=>b.type==='text').map(b=>b.text).join('')??''
  assert.ok(/(?:3|三)\s*笔/.test(text) && ['42.60','A12','A14','A16'].every(x=>text.includes(x)),
    'The lead must report the verified total, count and paid order IDs in its final message')
  const replies=logs.flatMap(x=>x.replies)
  assert.equal(replies.reduce((sum,e)=>sum+e.data.usage.totalTokens,0),proof.totalTokens)
  assert.ok(replies.every(e=>e.data.message.source?.provider==='deepseek-official' &&
    e.data.message.source.model==='deepseek-flash'))
  return {distinctSessions:true,reviewerWithoutBriefing:true,correctFinalAnswer:true,usageReconciled:true}
}
