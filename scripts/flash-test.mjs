import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {readFileSync,globSync} from 'node:fs'
import {zstdDecompressSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {join,resolve} from 'node:path'
import manifest from '../package.json' with {type:'json'}
import {deepseekKey,orders as csv} from './local-profile.mjs'
import {setTimeout as sleep} from 'node:timers/promises'
import {openHost,root,until,redact} from './host-fixture.mjs'

const dsh=resolve(process.env.DSH_TEST_ROOT || '.verification/rc4')
const preview=process.argv.includes('--preview')
if (!preview && !process.argv.includes('--live')) throw new Error('Choose --preview or explicitly opt in to a billed Flash test with --live.')
const liveKey=()=>deepseekKey(dsh)
const archive=join(root,'release',manifest.name+'-'+manifest.version+'.tgz')
const fixture=await openHost({dsh,archive,liveKey,preview})
const {page,tmp,cwd}=fixture
function events() {
  return globSync('home/sessions/**/*.zstd',{cwd:tmp}).flatMap(f=>{
    try {return zstdDecompressSync(readFileSync(join(tmp,f))).toString().trim().split('\n').map(JSON.parse)}
    catch{return []}
  }).sort((a,b)=>a.seq-b.seq)
}
const readRecord=()=>{
  const f=globSync('home/storages/persistent_lab/runs/*.json',{cwd:tmp})[0]
  return f && JSON.parse(readFileSync(join(tmp,f),'utf8')).record
}
const dock=page.getByRole('region',{name:'持续模式控制'})
const editor=page.locator('[data-composer-input][contenteditable=true]').last()
const menu=page.getByRole('button',{name:/选择模型/}).last()
const toggle=page.getByRole('switch',{name:'持续模式'})
const capture=name=>page.screenshot({path:join(tmp,name+'.png')})
const text=preview?'核对订单表，统计已支付的笔数和总金额。':'分两轮只读核对工作目录中的 orders.csv。第一轮只用 read 读取表格，然后仅答「读取完成」并结束本轮，保留目标等待系统自动续轮，不要调用 update_goal。第二轮收到系统 goal_round 时，按已有表格汇总 status 为 paid 的订单，用 get_goal 及 update_goal 标记 complete，最后用一行中文给出笔数、总额（保留两位小数）和订单号。不要联网、执行命令或改文件。'
const file=join(cwd,'deepseek-harness/default-workspace/orders.csv')
try {
  await mkdir(join(cwd,'deepseek-harness/default-workspace'),{recursive:true})
  await writeFile(file,csv,{flag:'wx'})
  await sleep(850)
  await editor.fill(text)
  await menu.click()
  await toggle.waitFor()
  console.log('Model selector:',redact(await menu.getAttribute('aria-label')||'').slice(0,90))
  await sleep(200)
  await capture('picker')
  const slider=page.getByRole('slider',{name:'推理等级'})
  assert.equal(await slider.count(),1)
  assert.equal(await page.locator('[data-model-menu] > button[role=menuitem]:visible').count(),1)
  const original=await menu.getAttribute('aria-label')
  const reopen=async()=>{
    if(await menu.getAttribute('aria-expanded')==='false') await menu.click()
    await toggle.waitFor()
  }
  if(preview) {
    await slider.press('End')
    await until(async()=>/Max/i.test(await menu.getAttribute('aria-label')),'native maximum effort')
    await reopen()
    await page.getByRole('menuitem',{name:'恢复默认推理等级'}).click()
    await until(async()=>await menu.getAttribute('aria-label')===original,'restore initial effort')
    await reopen()
    await slider.click({position:{x:8,y:12}})
    await until(async()=>/Low/i.test(await menu.getAttribute('aria-label')),'native low effort')
    await reopen()
    await slider.press('ArrowRight')
    await until(async()=>await menu.getAttribute('aria-label')===original,'keyboard effort')
    await reopen()
  }
  await toggle.click()
  await dock.waitFor()
  await dock.getByRole('timer').waitFor()
  assert.equal((await editor.innerText()).trim(),text)
  assert.equal(await page.locator('[data-composer-command]').count(),0)
  await until(async()=>await toggle.getAttribute('aria-checked')==='true','enabled switch')
  await sleep(200)
  await capture('enabled')
  const card=page.locator('[data-model-menu]')
  assert.equal(await card.locator('.pl-caption strong').innerText(),'持续模式')
  assert.equal(await dock.locator('.pl-open strong').innerText(),'持续模式')
  assert.equal(await menu.locator('span:has(> [data-model-id])').evaluate(node=>
    getComputedStyle(node,'::after').content),'"持续模式"')
  await card.screenshot({path:join(tmp,'model.png')})

  assert.equal(await slider.count(),0)
  assert.equal(await menu.getAttribute('aria-label'),original)
  await toggle.click()
  await dock.waitFor({state:'hidden'})
  assert.equal((await editor.innerText()).trim(),text)
  await toggle.click()
  await dock.getByRole('timer').waitFor()
  await editor.click({position:{x:8,y:8}})
  await toggle.waitFor({state:'hidden'})
  await sleep(220)
  await capture('bubble')
  const frame=await page.locator('[data-composer-card]').last().boundingBox()
  await page.screenshot({path:join(tmp,'composer.png'),clip:{x:frame.x-18,y:frame.y-52,
    width:frame.width+36,height:frame.height+70}})
  const pill=await dock.getByRole('timer').locator('../..').boundingBox()
  const inputBox=await editor.boundingBox()
  assert.ok(Math.abs(pill.x+pill.width/2-inputBox.x-inputBox.width/2)<10)
  assert.ok(pill.y+pill.height<=inputBox.y)
  assert.equal(await dock.getByRole('timer').textContent(),'00:00')
  await dock.getByRole('button',{name:'持续模式设置'}).click()
  if (preview) {
    const add=dock.getByRole('combobox',{name:'添加验收命令'})
    for (const id of ['npmTest','npmBuild','npmLint']) await add.selectOption(id)
    assert.ok(await add.isDisabled())
    await dock.getByRole('button',{name:'移除 npm run lint'}).click()
    await dock.locator('.pl-card').screenshot({path:join(tmp,'strict.png')})
    await dock.getByRole('button',{name:'保存设置'}).click()
    await dock.getByText('严格验收 · 2').waitFor()
    await dock.getByRole('button',{name:'持续模式设置'}).click()
    assert.equal(await dock.locator('.pl-chip').count(),2)
    await page.setViewportSize({width:390,height:844})
    await sleep(300)
    assert.ok(await dock.locator('.pl-body').evaluate(n=>n.scrollWidth<=n.clientWidth+1))
    assert.ok(await dock.getByRole('button',{name:'保存设置'}).evaluate(n=>{
      const r=n.getBoundingClientRect()
      return document.elementFromPoint(r.left+r.width/2,r.bottom-2)===n
    }))
    await capture('strict-mobile')
    await page.setViewportSize({width:1360,height:890})
  }
  await dock.getByRole('spinbutton').first().fill('3')
  await dock.getByRole('spinbutton').nth(1).fill('1')
  await dock.getByRole('checkbox').check()
  assert.equal(await dock.getByRole('combobox').count(),0)
  await dock.getByRole('button',{name:'保存设置'}).click()
  await dock.getByRole('button',{name:'保存设置'}).waitFor({state:'hidden'})
  await dock.getByText('只报告',{exact:true}).waitFor()
  await capture('ready')
  if (!preview) {
    assert.match(await menu.getAttribute('aria-label'),/Flash/i)
    await editor.press('Enter')
    await until(()=>readRecord(),'persisted initial goal',7000)
    assert.equal(readRecord().cap,1)
    assert.equal(readRecord().reportOnly,true)
    await sleep(1450)
    await capture('running')
    const timer=await dock.getByRole('timer').textContent()
    console.log('Timer',timer)
    await until(()=>{
      const history=events()
      const last=history.findLast(e=>e.type==='turn/end')
      if (last?.data.reason.kind==='failed' || history.some(e=>e.type==='assistant/attempt')) throw new Error('DeepSeek request failed')
      return last && history.filter(e=>e.type==='turn/end').length>=history.filter(e=>e.type==='turn/start').length && (readRecord()?.end==='complete' || history.filter(e=>e.type==='turn/end').length>1)
    },'Flash task',90000)
    await dock.getByText('目标已完成').waitFor()
    await sleep(2400)
    const history=events()
    const answers=history.filter(e=>e.type==='assistant/message')
    const final=answers.slice(-1).flatMap(e=>(e.data.message||e.data).content??[]).filter(b=>b.type==='text').map(b=>b.text).join('\n')
    const route=answers[0]?.data.message.source
    const usage=Object.fromEntries(['inputTokens','cacheReadTokens','cacheWriteTokens','outputTokens','totalTokens'].map(
      key=>[key,answers.reduce((n,a)=>n+(a.data.usage?.[key]??0),0)]))
    const logged=history.filter(e=>e.type==='user/message'&&e.data.source.kind==='goal'&&e.data.source.round>0)
    const proof={
      archiveSHA256:createHash('sha256').update(await readFile(archive)).digest('hex'),
      dsh:fixture.version,provider:route?.provider,model:route?.model,selection:original,
      allFlash:answers.length>0&&answers.every(e=>e.data.message.source.provider==='deepseek-official'&&e.data.message.source.model==='deepseek-flash'),
      usage,
      turns:history.filter(e=>e.type==='turn/end').length,roundMessages:logged.length,
      elapsedMs:readRecord().stoppedAt-readRecord().start,timerDuringRun:timer,timerAtCompletion:await dock.getByRole('timer').textContent(),
      originalMessages:history.filter(e=>e.type==='user/message'&&e.data.source.kind==='user').length,
      goalCreations:history.filter(e=>e.type==='goal/change'&&e.data.operation==='create').length,
      steps:answers.length,automaticRounds:readRecord().round,finish:readRecord().end,
      tools:history.filter(e=>e.type==='tool/call').map(e=>e.data.name),
      totalsCorrect:/42[.]60/.test(final)&&/(3|三)\s*(笔|单|条)|笔数\D*3/.test(final)&&['A12','A14','A16'].every(id=>final.includes(id))&&!/A13|A15/.test(final),
      unmodified:await readFile(file,'utf8')===csv,
      pageErrors:fixture.errors.length,
    }
    console.log('Flash proof',proof)
    await capture('done')
    await dock.getByRole('button',{name:'持续模式详情'}).click()
    await capture('details')
    assert.ok(proof.allFlash)
    assert.equal(proof.originalMessages,1)
    assert.equal(proof.turns,2)
    assert.equal(proof.automaticRounds,1)
    assert.equal(proof.roundMessages,1)
    assert.notEqual(proof.timerDuringRun,'00:00')
    assert.ok(answers.length<=7)
    assert.ok(history.some(e=>e.type==='tool/call' && e.data.name==='read' && e.seq<logged[0].seq))
    assert.ok(history.some(e=>e.type==='tool/call' && e.data.name==='update_goal' && e.seq>logged[0].seq))
    assert.equal(proof.goalCreations,1)
    assert.equal(proof.finish,'complete')
    assert.ok(proof.tools.includes('read') && proof.tools.includes('update_goal'))
    assert.ok(proof.totalsCorrect && proof.unmodified)
    assert.equal(proof.pageErrors,0)
    await writeFile(join(tmp,'proof.json'),JSON.stringify(proof,null,2))
    console.log('PASS DeepSeek Flash')
  } else {
    await page.emulateMedia({colorScheme:'dark'})
    await page.setViewportSize({width:390,height:844})
    await sleep(350)
    await capture('mobile')
    await menu.click()
    await toggle.waitFor()
    await sleep(250)
    await capture('mobile-menu')
    const box=await page.locator('[data-model-menu]').boundingBox()
    assert.ok(box.x>=0&&box.x+box.width<=390&&box.y>=0)
    await page.getByRole('menuitem',{name:'关闭持续模式'}).click()
    await dock.waitFor({state:'hidden'})
    await reopen()
    await page.locator('[data-model-menu] > button[role=menuitem]:visible').first().click()
    await page.locator('[data-model-menu][role=group] [data-model-id=deepseek-flash]').first().waitFor()
    await page.keyboard.press('Escape')
    await toggle.waitFor()
    await page.keyboard.press('Escape')
    await toggle.waitFor({state:'hidden'})
    assert.equal(readRecord(),undefined)
    assert.equal(events().filter(e=>e.type==='assistant/message').length,0)
    assert.equal(fixture.errors.length,0)
    console.log('PASS native UI, no model request')
  }
} catch (err) {
  await capture('debug').catch(()=>{})
  const history=events()
  console.log('Event types',history.slice(-14).map(e=>e.type))
  console.log('UI errors',fixture.errors.length, 'record',readRecord()?.end,readRecord()?.round)
  console.log('Failure',redact(err.message).slice(0,450))
  process.exitCode=1
} finally {
  await fixture.close()
}
