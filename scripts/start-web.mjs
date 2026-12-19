// Local opt-in Web launcher. It never edits the user's installed DSH profile.
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {existsSync} from 'node:fs'
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import manifest from '../package.json' with {type:'json'}
import {deepseekKey,isolatedEnv,orders} from './local-profile.mjs'

const root=resolve(import.meta.dirname,'..')
const dsh=join(root,'.verification/rc4')
const cli=join(dsh,'node_modules/@deepseek-ai/dsh/lib/bin.js')
const archive=join(root,'release',manifest.name+'-'+manifest.version+'.tgz')
const check=process.argv.includes('--check')
const read=path=>readFile(path,'utf8')

async function main(){
  if (!existsSync(cli)||!existsSync(archive)) throw new Error('未找到本地 DSH 或插件包，请查看 TRIAL.md。')
  if (JSON.parse(await read(join(dsh,'node_modules/@deepseek-ai/dsh/package.json'))).version!=='0.3.0-rc.4')
    throw new Error('试用入口要求项目内的 DSH 0.3.0-rc.4。')
  const base=check?await mkdtemp(join(root,'.verification/launch-')):join(root,'.trial')
  const env=isolatedEnv(base)
  const profile=join(env.DSH_HOME,'profiles/web')
  const cwd=join(base,'documents')
  const workspace=join(cwd,'deepseek-harness/default-workspace')
  const first=!existsSync(join(profile,'cordis.yml'))
  for(const dir of [env.DSH_AGENTS_HOME,env.TEMP,workspace]) await mkdir(dir,{recursive:true})
  const setup=(...args)=>execFileSync(process.execPath,[cli,...args],{
    cwd,env,windowsHide:true,timeout:90000,stdio:['ignore','pipe','pipe'],
  })
  if(first) {
    setup('web','--help')
    // Only replace the empty default generated in this brand-new profile.
    const patch=join(profile,'cordis.patch.yml')
    const initial=(await read(patch)).replace(/^\s*#.*$/gm,'').trim()
    if (initial!=='[]') throw new Error('新配置的补丁文件已有内容，已保留原文件。')
    await writeFile(patch,[
      '- id: workspace-controller',
      '  config:',
      '    documentsDirectory: '+JSON.stringify(cwd),
      '- id: agent-default-model',
      '  config:',
      '    provider: deepseek-official',
      '    model: deepseek-flash',
      '- id: session-title-llm',
      '  disabled: true',
      '- id: llm-deepseek',
      '  config:',
      '    baseURL: https://api.deepseek.com/anthropic',
      '    apiKeyEnv: DEEPSEEK_API_KEY','',
    ].join('\n'))
    if (!existsSync(join(workspace,'orders.csv'))) await writeFile(join(workspace,'orders.csv'),orders,{flag:'wx'})
  }
  const installed=join(profile,'node_modules/dsh-persistent-lab')
  if(!existsSync(join(installed,'package.json'))) setup('plugin','--profile','web','add',archive)
  for(const file of ['lib/client.js','lib/index.mjs','cordis.patch.yml']) {
    if (!(await readFile(join(installed,file))).equals(await readFile(join(root,file))))
      throw new Error('试用目录和当前插件的版本不一致。请先核对 TRIAL.md 中的升级步骤。')
  }

  const args=[cli,'web','--host','127.0.0.1','--port','0']
  if(check) args.push('--no-open')
  const key=await deepseekKey(dsh)
  if(!check) {
    console.log('DSH 持续模式 · 本机独立试用，Ctrl+C 退出。')
    console.log('工作区：',workspace)
    console.log('默认使用 DeepSeek Flash，发送任务会产生 API 用量。')
  }
  const child=spawn(process.execPath,args,{cwd,env:{...env,DEEPSEEK_API_KEY:key},
    stdio:check?['ignore','pipe','pipe']:'inherit',windowsHide:true})
  const exit=once(child,'exit')
  if(!check) {
    // The terminal also delivers Ctrl+C to the foreground child.
    const interrupt=()=>{if(child.exitCode===null && !child.killed)child.kill('SIGINT')}
    process.once('SIGINT',interrupt)
    const [code]=await exit
    process.removeListener('SIGINT',interrupt)
    process.exitCode=code??0
    return
  }
  // The self-check does not open a browser, print the local session URL,
  // send a prompt, or visit the real trial profile.
  let timer
  try {
    await new Promise((done,fail)=>{
      let output=''
      timer=setTimeout(()=>fail(new Error('DSH 试用服务未在限定时间内就绪。')),45000)
      for(const stream of [child.stdout,child.stderr]) stream.on('data',buf=>{
        output=(output+buf.toString()).slice(-6000)
        if(/http:\/\/127\.0\.0\.1:\d+\/\?token=/.test(output)) done()
      })
      exit.then(()=>fail(new Error('DSH 服务未能启动。')),fail)
    })
  } finally {
    clearTimeout(timer)
    if(child.exitCode===null && !child.killed) child.kill()
    await exit
  }
  if(!base.startsWith(join(root,'.verification','launch-'))) throw new Error('自检目录异常。')
  setup('plugin','--profile','web','remove','dsh-persistent-lab')
  const remaining=JSON.parse(await read(join(profile,'package.json')))
  if(remaining.dsh.profile.bundles.includes('dsh-persistent-lab') ||
     remaining.dependencies?.['dsh-persistent-lab'] || await read(join(workspace,'orders.csv'))!==orders)
    throw new Error('自检配置的卸载或工作区检查未通过。')
  console.log('PASS · DSH 0.3.0-rc.4 临时安装、启动、卸载通过，示例表未改变。')
}

main().catch(e=>{
  // A CLI failure may include the launch URL in its captured stderr.
  console.error(e?.stderr?'本机 DSH 初始化失败，请核对版本与包管理器，详见 TRIAL.md。':e.message)
  process.exitCode=1
})
