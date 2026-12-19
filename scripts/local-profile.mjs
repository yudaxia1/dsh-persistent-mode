// Used only by local trials and integration checks. Not shipped in the plugin.
import {readFile} from 'node:fs/promises'
import {join,dirname,delimiter} from 'node:path'
import {pathToFileURL} from 'node:url'

export function isolatedEnv(base) {
  const keep=['PATH','SystemRoot','SystemDrive','USERNAME','USERPROFILE','LOCALAPPDATA','APPDATA','ProgramFiles','ProgramFiles(x86)','ProgramData','ProgramW6432','COMSPEC','PATHEXT','OS','WINDIR','PROCESSOR_ARCHITECTURE','HOMEDRIVE','HOMEPATH','HOME','LANG','LC_ALL']
  return {
    ...Object.fromEntries(keep.filter(k=>process.env[k]).map(k=>[k,process.env[k]])),
    DSH_HOME:join(base,'home'),DSH_AGENTS_HOME:join(base,'agents'),
    DSH_TELEMETRY_DISABLED:'1',DO_NOT_TRACK:'1',NO_COLOR:'1',
    PATH:dirname(process.execPath)+delimiter+process.env.PATH,
    TEMP:join(base,'tmp'),TMP:join(base,'tmp'),
  }
}
export async function deepseekKey(dsh) {
  if (process.env.DEEPSEEK_API_KEY?.trim()) return process.env.DEEPSEEK_API_KEY.trim()
  const path=join(process.env.DSH_HOME || join(process.env.USERPROFILE || process.env.HOME,'.dsh'),'.credentials.yaml')
  let key
  try {
    const yaml=await import(pathToFileURL(join(dsh,'node_modules/yaml/dist/index.js')).href)
    key=yaml.parse(await readFile(path,'utf8')).refs?.DEEPSEEK_API_KEY
  } catch { /* parsing errors may contain file contents */ }
  if(typeof key!=='string'||!key.trim()) throw new Error('未找到本机 DEEPSEEK_API_KEY，请先检查 DSH 凭据或环境变量。')
  return key.trim()
}
export const orders='id,status,amount\nA12,paid,12.35\nA13,refunded,100\nA14,paid,7.25\nA15,pending,3.01\nA16,paid,23.00\n'
