// Optional local regression check using the installed DSH JSON backend.
// Run in a disposable directory under .verification, never a DSH profile.
import assert from 'node:assert/strict'
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {once} from 'node:events'
import {writeSnapshot} from '../src/host/storage.mjs'

if (!isMainThread) {
  const until=Date.now()+15000
  parentPort.postMessage('ready')
  while (Date.now()<until) {
    try {readFileSync(workerData)} catch { /* a replace can briefly hide the file */ }
  }
} else {
  const dsh=resolve(process.env.DSH_TEST_ROOT||'.verification/rc4')
  const base=resolve(import.meta.dirname,'../.verification')
  mkdirSync(base,{recursive:true})
  const dir=mkdtempSync(join(base,'publish-'))
  const file=join(dir,'atomic.ts'),target=join(dir,'record.json')
  // Node can load a standalone TypeScript file but won't strip types in node_modules.
  copyFileSync(join(dsh,'node_modules/@deepseek-ai/dsh-storage-json/src/atomic.ts'),file)
  const {writeAtomic}=await import(pathToFileURL(file).href)
  writeFileSync(target,'{}',{flag:'wx'})
  const reader=new Worker(import.meta.filename,{workerData:target})
  try {
    await once(reader,'message')
    let failures=0
    const table={async put(k,v) {
      try {await writeAtomic(k,JSON.stringify(v))}
      catch (e) {failures++;throw e}
    }}
    for (let n=1;n<=800;n++) await writeSnapshot(table,target,{n,data:'x'.repeat(1024)})
    assert.equal(JSON.parse(readFileSync(target,'utf8')).n,800)
    console.log('PASS 800/800 ordered publications, transient errors recovered:',failures)
  } finally {await reader.terminate()}
}
