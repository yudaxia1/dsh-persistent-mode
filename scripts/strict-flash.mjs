// Explicitly opted-in integration check. Real DSH Web, real Flash, fresh profile.
// No credentials, prompt text, tool arguments, paths or reasoning in the proof.
import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {readFileSync,globSync} from 'node:fs'
import {zstdDecompressSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {join,resolve} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import manifest from '../package.json' with {type:'json'}
import {deepseekKey} from './local-profile.mjs'
import {openHost,root,until,redact} from './host-fixture.mjs'

const preview=process.argv.includes('--preflight')
if (!preview && !process.argv.includes('--live')) throw new Error('Pass --live to opt in to the billed Flash check.')
const dsh=resolve(process.env.DSH_TEST_ROOT||'.verification/rc4')
const archive=join(root,'release',manifest.name+'-'+manifest.version+'.tgz')
const fixture=await openHost({dsh,archive,liveKey:()=>deepseekKey(dsh),preview,strict:true})
const {page,tmp,cwd}=fixture
const files=pattern=>globSync(pattern,{cwd:tmp})
function events(){
  return files('home/sessions/**/*.zstd').flatMap(f=>{
    try {return zstdDecompressSync(readFileSync(join(tmp,f))).toString().trim().split('\n').map(JSON.parse)}
    catch {return []}
  }).sort((a,b)=>a.seq-b.seq)
}
function record(){
  try {return JSON.parse(readFileSync(join(tmp,files('home/storages/persistent_lab/runs/*.json')[0]),'utf8')).record}
  catch {return null}
}
const dock=page.getByRole('region',{name:'持续模式控制'})
const editor=page.locator('[data-composer-input][contenteditable=true]').last()
const capture=name=>dock.screenshot({path:join(tmp,name+'.png')})
const test="import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport {readFileSync} from 'node:fs'\nconst amounts=JSON.parse(readFileSync(new URL('amounts.json',import.meta.url),'utf8'))\ntest('paid order total in cents',()=>assert.equal(amounts.reduce((a,b)=>a+b,0),4260))\n"
const samples={correct:'[1235,500,2525]',wrong:'[1235,500,2524]'}
const task='请按顺序完成这次持续模式验收。第一步只调用一次 wait_agent，timeout_ms 必须为 30000，等待我点击立即检查。即使等待因用户唤醒被取消也直接继续。第二步在默认目录用原生 shell 工具前台运行精确命令 node --test --test-isolation=none，不设置 workdir，不加任何其他命令，不写入。成功后用 get_goal 和 update_goal 标记 complete，最后用一句话报告测试结果。请勿委派、提权或重启作业。'
async function check(){
  const project=join(cwd,'deepseek-harness/default-workspace')
  await mkdir(project,{recursive:true})
  const file=join(project,'orders.test.mjs')
  await writeFile(file,test,{flag:'wx'})
  const amounts=join(project,'amounts.json')
  await writeFile(amounts,preview?samples.wrong:samples.correct,{flag:'wx'})
  await sleep(650)
  await editor.fill(task)
  const menu=page.getByRole('button',{name:/选择模型/}).last()
  assert.match(await menu.getAttribute('aria-label'),/Flash/i)
  await menu.click()
  await page.getByRole('switch',{name:'持续模式'}).click()
  await dock.waitFor()
  await editor.click({position:{x:10,y:8}})
  await dock.getByRole('button',{name:'持续模式设置'}).click()
  await dock.getByRole('combobox',{name:'添加验收命令'}).selectOption('nodeSingle')
  await dock.getByRole('spinbutton').first().fill('3')
  await dock.getByRole('spinbutton').nth(1).fill('2')
  await dock.getByRole('button',{name:'保存设置'}).click()
  await dock.getByText('严格验收 · 1').waitFor()
  assert.equal((await editor.innerText()).trim(),task)
  await editor.press('Enter')
  await until(()=>record()?.checks?.[0]?.id==='nodeSingle','strict goal admission')
  if (preview) {
    const stage=async name=>until(()=>{
      const logs=fixture.logs()
      if(logs.includes('LAB PREFLIGHT ERROR')) throw new Error(logs.split('LAB PREFLIGHT ERROR').at(-1).slice(0,180))
      return logs.includes('LAB STAGE '+name)
    },name,24000)
    await stage('failed')
    await until(()=>record()?.denied===1,'first denial')
    assert.equal(record().checks[0].state,'failed')
    assert.equal(record().checks[0].exitCode,1)
    await writeFile(amounts,samples.correct)
    await sleep(200)
    await writeFile(join(cwd,'ack-failed'),'ready',{flag:'wx'})
    await stage('passed')
    await until(()=>record()?.checks[0].state==='passed','corrected inputs verified')
    assert.equal(record().checks[0].exitCode,0)
    await writeFile(amounts,samples.wrong)
    await until(()=>record()?.checks[0].state==='stale','local change invalidates evidence')
    await writeFile(join(cwd,'ack-passed'),'ready',{flag:'wx'})
    await stage('paused')
    await until(()=>record()?.pauseReason==='verification','pause on second denial')
    await dock.getByText('已暂停 · 验收未通过',{exact:true}).waitFor()
    await dock.getByRole('button',{name:'持续模式详情'}).click()
    await capture('stale')
    assert.equal(record().steps,0)
    assert.equal(record().denied,2)
    assert.equal(record().checks[0].attempts,2)
    assert.equal(record().end,null)
    assert.equal(await readFile(file,'utf8'),test)
    console.log('PASS real DSH without inference: exit 1, completion denied, exit 0, edited, stale, second denial pauses')
    return
  }
  await dock.getByRole('button',{name:'持续模式详情'}).click()
  const wake=dock.getByRole('button',{name:'立即检查'})
  await until(async()=>await wake.isVisible() || record()?.end || record()?.pauseReason,'native wait',45000)
  assert.ok(await wake.isVisible(),'Flash did not start the requested native wait')
  const before=record().steps
  await sleep(1700)
  await capture('waiting')
  assert.equal(record().steps,before,'no additional inference during wait')
  await wake.click()
  await wake.waitFor({state:'hidden'})
  await until(()=>{
    const r=record()
    const history=events()
    if (history.some(e=>e.type==='goal/change' && e.data.operation==='block')) throw new Error('Goal blocked')
    if (r?.pauseReason) throw new Error('Unexpected pause '+r.pauseReason)
    if (history.some(e=>e.type==='turn/end' && ['error','blocked','max-tokens'].includes(e.data.reason.kind))) throw new Error('Unexpected model stop')
    return r?.end && history.filter(e=>e.type==='turn/start').length===history.filter(e=>e.type==='turn/end').length
  },'strict completion',65000)
  await dock.getByText('已交付 · 验收通过',{exact:true}).waitFor()
  await sleep(1100)
  if (!await dock.locator('.pl-result').isVisible()) await dock.getByRole('button',{name:'持续模式详情'}).click()
  await until(async()=>(await dock.innerText()).includes('模型回复 '+record().steps+' 次'),'last usage refresh')
  await capture('verified')
  await page.setViewportSize({width:390,height:844})
  await sleep(350)
  assert.ok(await dock.locator('.pl-body').evaluate(n=>n.scrollWidth<=n.clientWidth+1))
  await capture('verified-mobile')
  const history=events(),r=record(),c=r.checks[0]
  const replies=history.filter(e=>e.type==='assistant/message')
  const proof={
    version:manifest.version,dsh:fixture.version,
    archiveSHA256:createHash('sha256').update(await readFile(archive)).digest('hex'),
    allFlash:replies.length>0&&replies.every(e=>e.data.message.source.provider==='deepseek-official'&&e.data.message.source.model==='deepseek-flash'),
    userMessages:history.filter(e=>e.type==='user/message'&&e.data.source.kind==='user').length,
    goals:history.filter(e=>e.type==='goal/change'&&e.data.operation==='create').length,
    steps:replies.length,tokens:r.tokens,cacheReadTokens:r.cacheRead,
    manualWake:r.evidence.some(e=>e.name==='wait_agent' && e.manualWake),
    tools:history.filter(e=>e.type==='tool/call').map(e=>e.data.name),
    check:c.id,attempts:c.attempts,state:c.state,exitCode:c.exitCode,jobLinked:Boolean(c.jobId&&c.seq),
    end:r.end,unmodified:await readFile(file,'utf8')===test && await readFile(amounts,'utf8')===samples.correct,pageErrors:fixture.errors.length,
  }
  console.log('Strict live proof',proof)
  assert.ok(proof.allFlash && proof.manualWake && proof.jobLinked && proof.unmodified)
  assert.equal(proof.userMessages,1)
  assert.equal(proof.goals,1)
  assert.equal(proof.steps,r.steps)
  assert.ok(proof.steps<=7)
  assert.equal(proof.state,'passed')
  assert.equal(proof.exitCode,0)
  assert.equal(proof.end,'complete')
  assert.equal(proof.pageErrors,0)
  await writeFile(join(tmp,'strict-proof.json'),JSON.stringify(proof,null,2)+'\n')
  console.log('PASS strict Flash')
}
try {
  await check()
} catch(e) {
  await page.screenshot({path:join(tmp,'strict-debug.png')}).catch(()=>{})
  const r=record()
  console.log('Status',r?.end,r?.round,r?.checks?.map(c=>[c.state,c.exitCode,c.attempts]),r?.denied,r?.pauseReason)
  console.log('Events',events().filter(e=>['job/registered','job/settled','tool/call','tool/result','turn/end'].includes(e.type)).slice(-22)
    .map(e=>[e.type,e.data.name??e.data.status??e.data.reason?.kind??e.data.message?.isError]))
  console.log('Failure',redact(e.message).slice(0,360))
  process.exitCode=1
} finally {await fixture.close()}
