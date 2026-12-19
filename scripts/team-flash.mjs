// Test the installed tarball and the native DSH subagent runtime, never a model proxy.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,globSync} from 'node:fs'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {zstdDecompressSync} from 'node:zlib'
import manifest from '../package.json' with {type:'json'}
import {MODES} from '../src/shared.mjs'
import {deepseekKey,orders} from './local-profile.mjs'
import {openHost,root,until,redact} from './host-fixture.mjs'
import {verifyHistory} from './fixture/team-history.mjs'

const preview=process.argv.includes('--preflight')
const mode=process.argv.includes('--review')?'review':'team'
const drift=mode==='review' && process.argv.includes('--drift')
if (!preview && !process.argv.includes('--live')) throw new Error('Use --live for a billed Flash run, or --preflight for the UI only.')
const dsh=resolve(process.env.DSH_TEST_ROOT||'.verification/rc4')
const archive=join(root,'release',manifest.name+'-'+manifest.version+'.tgz')
const fixture=await openHost({dsh,archive,liveKey:()=>deepseekKey(dsh),preview,team:true,drift})
const {tmp,cwd,page}=fixture
const files=pattern=>globSync(pattern,{cwd:tmp})
function events(){
  return files('home/sessions/**/*.zstd').flatMap(f=>{
    try {return zstdDecompressSync(readFileSync(join(tmp,f))).toString().trim().split('\n').map(JSON.parse)}
    catch {return []}
  })
}
function record(){
  try {return JSON.parse(readFileSync(join(tmp,files('home/storages/persistent_lab/runs/*.json')[0]),'utf8')).record}
  catch {return null}
}
const dock=page.getByRole('region',{name:'持续模式控制'})
const editor=page.locator('[data-composer-input][contenteditable=true]').last()
const capture=name=>dock.screenshot({path:join(tmp,name+'.png')})
const task='请用 read 读取当前工作区的 orders.csv，独立核对 status 为 paid 的订单是否恰好 3 笔、合计 42.60 元、订单号为 A12、A14、A16。只核对这个文件，不联网、不改文件、不执行命令。主会话在核实后用 get_goal 和 update_goal 标记 complete，最后一行给出笔数、总额和订单号。'
async function check(){
  const project=join(cwd,'deepseek-harness/default-workspace')
  await mkdir(project,{recursive:true})
  const csv=join(project,'orders.csv')
  await writeFile(csv,orders,{flag:'wx'})
  await delay(600)
  const objective=drift?'验收条件是表内 paid 记录必须与下列三个要求完全一致，金额差一分钱也算未通过。如果提交时发现不符，外部数据源会自动重新同步一次，请再次 read 复核全部条件并在符合后重新提交。'+task:task
  await editor.fill(objective)
  const menu=page.getByRole('button',{name:/选择模型/}).last()
  assert.match(await menu.getAttribute('aria-label'),/Flash/i)
  await menu.click()
  await page.getByRole('switch',{name:'持续模式'}).click()
  await dock.waitFor()
  await editor.click({position:{x:12,y:8}})
  const settings=dock.getByRole('button',{name:'持续模式设置'})
  await settings.click()
  const picker=dock.getByRole('combobox',{name:'协作方式'})
  assert.equal(await picker.inputValue(),'off')
  await picker.selectOption(mode)
  await dock.getByRole('spinbutton').first().fill('4')
  await dock.getByRole('spinbutton').nth(1).fill('2')
  await capture(mode+'-setup')
  await dock.getByRole('button',{name:'保存设置'}).click()
  await dock.getByText(MODES[mode],{exact:true}).waitFor()
  assert.equal((await editor.innerText()).trim(),objective)
  if (preview) {
    await settings.click()
    assert.equal(await picker.inputValue(),mode)
    await picker.selectOption('review')
    await dock.getByRole('checkbox').check()
    assert.equal(await picker.count(),0)
    await dock.getByRole('checkbox').uncheck()
    assert.equal(await picker.inputValue(),'off')
    await dock.getByRole('button',{name:'收起',exact:true}).click()
    await settings.click()
    assert.equal(await picker.inputValue(),mode)
    assert.equal(record(),null)
    console.log('PASS real DSH collaboration settings, no model request')
    return
  }
  await editor.press('Enter')
  await until(()=>record()?.team?.mode===mode,'team admission')
  const details=dock.getByRole('button',{name:'持续模式详情'})
  await details.click()
  let seenReview=false,seenParallel=false
  await until(async()=>{
    const r=record()
    if (!r) return false
    if (r.pauseReason || (r.team.problem && !(drift && r.team.problem==='issues')))
      throw new Error('Unexpected review state '+(r.team.problem||r.pauseReason))
    const members=r.team.members
    if (!seenParallel && members.filter(m=>m.state==='running' && m.role!=='review').length===2 &&
        await dock.getByText('并行分析中',{exact:true}).isVisible()) {
      await capture('parallel')
      seenParallel=true
    }
    if (!seenReview && members.some(m=>m.state==='running' && m.role==='review') &&
        await dock.getByText('独立审查中',{exact:true}).isVisible()) {
      await capture(mode+'-reviewing')
      seenReview=true
    }
    const history=events()
    if (history.some(e=>e.type==='goal/change' && e.data.operation==='block')) throw new Error('Goal blocked')
    if (history.some(e=>e.type==='turn/end' && e.data.reason.kind==='failed')) throw new Error('Unexpected model stop')
    return r.end && history.filter(e=>e.type==='turn/start').length===history.filter(e=>e.type==='turn/end').length
  },'review gate completion',142000)
  await dock.getByText('已交付 · 审查通过',{exact:true}).waitFor()
  const r=record()
  if (!await dock.locator('.pl-team').isVisible()) await details.click()
  await until(async()=>(await dock.innerText()).includes('模型回复 '+r.steps+' 次'),'last reply')
  await dock.locator('.pl-member summary').last().click()
  const finding=dock.locator('.pl-member[open] .pl-finding')
  await finding.waitFor()
  assert.match(await finding.innerText(),/orders\.csv:[1-6]/)
  await capture(mode+'-complete')
  if (drift) {
    await dock.locator('.pl-member summary').last().click()
    await dock.locator('.pl-member summary').first().click()
    await finding.waitFor()
    assert.match(await finding.innerText(),/42\.59|22\.99|0\.01|一分/)
    await capture('review-rejected')
  }
  await page.setViewportSize({width:390,height:844})
  await delay(400)
  assert.ok(await dock.locator('.pl-body').evaluate(n=>n.scrollWidth<=n.clientWidth+1))
  assert.ok(await dock.locator('.pl-pill').evaluate(n=>n.scrollWidth<=n.clientWidth+1))
  await capture(mode+'-mobile')
  const history=events(),replies=history.filter(e=>e.type==='assistant/message')
  const tools=history.filter(e=>e.type==='tool/call').map(e=>e.data.name)
  const members=r.team.members
  const starts=fixture.logs().match(/LAB child start spawn true \d+/g)??[]
  const briefings=history.filter(e=>e.type==='user/message'&&JSON.stringify(e.data).includes('成员结果仅为'))
  const analysesDelivered=briefings.some(e=>['实现分析员','风险检查员'].every(role=>JSON.stringify(e.data).includes(role)))
  const firstRejected=fixture.logs().includes('LAB introduced one-cent difference') &&
    fixture.logs().includes('LAB corrected after rejected completion') && members[0].state==='issues'
  const proof={
    version:manifest.version,dsh:fixture.version,mode,
    archiveSHA256:createHash('sha256').update(await readFile(archive)).digest('hex'),
    allFlash:replies.length>0&&replies.every(e=>e.data.message.source?.provider==='deepseek-official'&&e.data.message.source.model==='deepseek-flash'),
    userMessages:history.filter(e=>e.type==='user/message'&&e.data.source.kind==='user').length,
    goals:history.filter(e=>e.type==='goal/change'&&e.data.operation==='create').length,
    localSpawns:starts.length,peakMembers:Math.max(0,...starts.map(s=>Number(s.split(' ').at(-1)))),
    parentSteps:r.steps,parentTokens:r.tokens,memberSteps:members.reduce((a,m)=>a+m.steps,0),
    totalTokens:members.reduce((a,m)=>a+m.tokens,r.tokens),members,tools,
    confirmedCitation:true,analysesDelivered,firstRejected,end:r.end,
    originalDataAtEnd:await readFile(csv,'utf8')===orders,pageErrors:fixture.errors.length,
  }
  const roles=mode==='team'?['analysis','risk','review']:drift?['review','review']:['review']
  assert.equal(analysesDelivered,mode==='team')
  assert.equal(firstRejected,drift)
  assert.deepEqual(members.map(m=>m.role),roles)
  assert.ok(members.every(m=>m.reads>0 && !m.denied && m.steps>0 && m.steps<=6 && m.tokens>0 && ['pass','issues'].includes(m.state)))
  assert.equal(members.at(-1).state,'pass')
  assert.ok(members.at(-1).criteria>0 && members.at(-1).differences===0)
  if (drift) assert.ok(members[0].differences>=1)
  assert.equal(proof.localSpawns,roles.length)
  assert.equal(proof.peakMembers,mode==='team'?2:1)
  assert.equal(proof.userMessages,1)
  assert.equal(proof.goals,1)
  assert.ok(proof.allFlash && proof.originalDataAtEnd && proof.parentSteps<=7 && proof.parentSteps>0)
  assert.equal(proof.parentSteps+proof.memberSteps,replies.length)
  assert.ok(tools.every(n=>['read','get_goal','update_goal','structured_output'].includes(n)))
  assert.equal(tools.filter(n=>n==='structured_output').length,roles.length)
  assert.equal(proof.end,'complete')
  assert.equal(proof.pageErrors,0)
  Object.assign(proof,verifyHistory(tmp,proof))
  console.log('Live proof',JSON.stringify(proof))
  await writeFile(join(tmp,mode+'-proof.json'),JSON.stringify(proof,null,2)+'\n')
}
try {await check()}
catch (error) {
  console.error(redact(error.message).slice(0,420))
  const r=record()
  console.error('State',JSON.stringify({end:r?.end,steps:r?.steps,team:r?.team,pause:r?.pauseReason,
    tools:events().filter(e=>e.type==='tool/call').map(e=>e.data.name)}))
  console.error('UI',redact(await dock.innerText({timeout:500}).catch(()=>'' )).slice(-350))
  console.error(fixture.logs().split('\n').filter(l=>/LAB child|error|warn|persistent-lab/i.test(l)).join('\n').slice(-1300))
  process.exitCode=1
} finally {await fixture.close()}
