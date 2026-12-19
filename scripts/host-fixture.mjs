/** Real DSH, throwaway owner profile, and the native DeepSeek Flash provider. */
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import {isolatedEnv} from './local-profile.mjs'
import { join, resolve } from 'node:path'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright-core'

export const root = resolve(import.meta.dirname, '..')
export const redact = text => text.replace(/(\?token=)[^\s]+/g, '$1[redacted]').replace(/\bsk-[a-zA-Z0-9_-]{8,}/g,'[redacted]')
export async function until(check, label, ms = 12000) {
  const start = Date.now()
  while (Date.now() - start < ms) {
    const value = await check()
    if (value) return value
    await sleep(80)
  }
  throw new Error('Timeout: ' + label)
}
export async function openHost({ dsh, archive, liveKey, preview=true, strict=false, team=false, drift=false }) {
  const modules = resolve(dsh, 'node_modules')
  const cli = resolve(modules, '@deepseek-ai/dsh/lib/bin.js')
  const version = JSON.parse(await readFile(resolve(modules, '@deepseek-ai/dsh/package.json'))).version
  const base = join(root, '.verification')
  await mkdir(base, { recursive: true })
  const tmp = await mkdtemp(join(base, 'web-'))
  const cwd = join(tmp, 'w')
  const profile = join(tmp, 'home/profiles/web')
  for (const d of [cwd, join(tmp,'agents'), join(tmp, 'tmp')]) await mkdir(d)
  const env=isolatedEnv(tmp)
  const runCli = (...args)=>execFileSync(process.execPath, [cli,...args],{cwd,env,windowsHide:true,encoding:'utf8',timeout:60000})
  runCli('web', '--help')
  if (archive) {
    const installation = runCli('plugin','--profile','web','add',resolve(archive))
    const installed=join(profile,'node_modules/dsh-persistent-lab')
    for(const filename of ['lib/index.mjs','lib/client.js','cordis.patch.yml']) {
      if(!(await readFile(join(installed,filename))).equals(await readFile(join(root,filename))))
        throw new Error('Stale installation: '+filename)
    }
    if (process.env.VERBOSE) console.log(installation.match(/Done in [^\n]*/)?.[0]??'Archive installed')
  }
  const patch = `- insert:
    - id: lab-flash-bounds
      name: ${JSON.stringify(join(root,'scripts/fixture/flash-bounds.mjs').replaceAll('\\','/'))}
- id: workspace-controller
  config:
    documentsDirectory: ${JSON.stringify(cwd)}
- id: agent-default-model
  config:
    provider: deepseek-official
    model: deepseek-flash
- id: session-title-llm
  disabled: true
- id: llm-deepseek
  config:
    baseURL: https://api.deepseek.com/anthropic
    apiKeyEnv: DEEPSEEK_API_KEY
    maxTokens: 1200
    reasoningEffort: ${preview?'high':'off'}
    retryPolicy:
      mode: normal
      maxRetries: 0
`
  let child, browser, page, logs='', origin, url
  const errors=[]
  async function stopServer() {
    if(child && child.exitCode===null && child.signalCode===null) {
      const end=once(child,'exit')
      child.kill()
      await end
    }
    child=null
  }
  async function close() {
    await browser?.close().catch(()=>{})
    await stopServer()
  }
  async function launch() {
    logs=''
    const hostEnv = {...env,DEEPSEEK_API_KEY:await liveKey(),LAB_ALLOW_FLASH:preview?'0':'1',LAB_STRICT_CHECK:strict?'1':'0',
      LAB_TEAM_CHECK:team?'1':'0',LAB_ORDER_DRIFT:drift?'1':'0',...(strict||team?{DSH_PERMISSION_MODE:'read-only'}:{})}
    child=spawn(process.execPath,[cli,'web','--host','127.0.0.1','--port','0','--no-open'],{cwd,env:hostEnv,windowsHide:true,stdio:['pipe','pipe','pipe']})
    for(const stream of [child.stdout,child.stderr]) stream.on('data',c=>{ logs+=c.toString() })
    url=await until(()=>{
      if(child.exitCode!==null) throw new Error('DSH exited with '+child.exitCode)
      return logs.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[\w-]+/)?.[0]
    },'DSH boot',40000)
    origin=new URL(url).origin
  }
  async function navigate() {
    await page.goto(url,{waitUntil:'domcontentloaded',timeout:20000})
    await sleep(1700)
    for (let i=0;i<12;i++) {
      const preview=page.getByRole('dialog',{name:'预览版说明'})
      const skip=page.getByRole('dialog').getByRole('button',{name:/关闭|稍后|跳过|暂不/}).first()
      if (await preview.isVisible()) {
        const proceed=preview.getByRole('button',{name:'继续'})
        if (await proceed.isEnabled({timeout:750}).catch(()=>false)) await proceed.click({timeout:1200}).catch(()=>{})
      }
      else if (await skip.isVisible()) await skip.click({timeout:1200}).catch(()=>{})
      else if (await page.getByRole('dialog').count()) {
        if (i===9) console.log(redact(await page.getByRole('dialog').first().ariaSnapshot()).slice(-360))
      }
      else if (await page.locator('[contenteditable=true]').count()) break
      else {
        const create=page.getByRole('button',{name:'新建会话',exact:true}).first()
        if(await create.isVisible()) await create.click({timeout:900}).catch(()=>{})
      }
      await sleep(500)
    }
  }
  try {
    await writeFile(join(profile,'cordis.patch.yml'),patch)
    await launch()
    console.log('DSH',version,'ready',tmp,archive?'plugin':'baseline')
    const path=process.env.CHROME_PATH ?? (process.platform==='win32'?'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe':undefined)
    browser=await chromium.launch({headless:true,executablePath:path,env,timeout:20000})
    const context=await browser.newContext({locale:'zh-CN',viewport:{width:1360,height:890},serviceWorkers:'block',deviceScaleFactor:1})
    await context.route('**/*', route=>{
      const u=new URL(route.request().url())
      return (u.origin===origin || ['blob:','data:'].includes(u.protocol))?route.continue():route.abort()
    })
    page=await context.newPage()
    page.setDefaultTimeout(6500)
    page.on('pageerror',e=>errors.push(redact(e.message)))
    page.on('console',msg=>{if(msg.type()==='error' && process.env.VERBOSE)console.log('Browser:',redact(msg.text()).slice(0,230))})
    await navigate()
    return {cwd,profile,tmp,version,page,errors,close,navigate,logs:()=>redact(logs),restart:async()=>{
      await page.goto('about:blank')
      await stopServer()
      await launch()
      await navigate()
    }}
  } catch(e) {
    console.error(redact(logs).slice(-2300))
    await close()
    throw e
  }
}
