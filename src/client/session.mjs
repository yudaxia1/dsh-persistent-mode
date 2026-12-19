import {DEFAULTS, ENDPOINT} from '../shared.mjs'

export const label='持续模式'
export function nextId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')
}

export function duration(ms) {
  const secs=Math.floor(Math.max(0,ms)/1000)
  const p=n=>String(n).padStart(2,'0')
  return (secs>=3600?Math.floor(secs/3600)+':':'')+p(Math.floor(secs/60)%60)+':'+p(secs%60)
}

export function makeModel(ctx,binding) {
  const id=binding.sessionId
  const input=ctx.conversation.input.for(binding.ctx)
  let value={data:null,settings:{...DEFAULTS},expanded:false,linking:false,busy:false,error:'',offline:false,dismissed:null}
  const listeners=new Set()
  let sequence=0,inFlight=false,again=false
  const update=change=>{
    value={...value,...change}
    for (const fn of [...listeners]) fn()
  }
  async function rpc(action,payload) {
    if (ctx.sessions.binding(id)!==binding) throw new Error('会话已切换，请回到原会话操作。')
    let response
    try {
      response=await ctx.connection.rpc.call('/api',ENDPOINT,{sessionId:id,action,input:payload})
    } catch { throw new Error('连接中断，请检查当前状态。未自动重试。') }
    if (!response?.ok) throw new Error(response?.error?.message || '当前连接无法使用持续模式。')
    return {...response.value,received:performance.now()}
  }
  const settingsOf=({minutes,rounds,reportOnly})=>({minutes,rounds,reportOnly})
  async function refresh() {
    if (inFlight || value.busy) {again=true;return}
    const rev=++sequence
    inFlight=true
    try {
      const data=await rpc('status',{})
      if (rev===sequence) {
        const armedBefore=value.data?.armed
        const changes={data,offline:false}
        if (!armedBefore && data.armed) changes.settings=settingsOf(data.armed)
        if (armedBefore && !data.armed) Object.assign(changes,{settings:{...DEFAULTS},expanded:false})
        if (data.warning) changes.error=data.warning
        update(changes)
      }
    } catch { if (rev===sequence) update({offline:true}) }
    finally {
      inFlight=false
      if (again && !value.busy) {again=false;void refresh()}
    }
  }
  async function mutate(action,payload) {
    if (value.busy) throw new Error('正在处理上一项操作。')
    sequence++
    update({busy:true,error:''})
    try {
      const data=await rpc(action,payload)
      update({data,offline:false,linking:false,expanded:action==='kill',dismissed:null,
        settings:data.armed?settingsOf(data.armed):{...DEFAULTS}})
    } catch(e) {
      update({error:e.message})
      again=true
      throw e
    } finally {
      update({busy:false})
      if (again && !inFlight) {again=false;void refresh()}
    }
  }
  async function arm(settings=DEFAULTS,focus=true) {
    await mutate('arm',{...settings,requestId:value.data?.armed?.requestId??nextId()})
    if (focus) input.focus()
  }
  async function unarm(focus=true) {
    if (!value.data?.armed) return
    await mutate('unarm',{requestId:value.data.armed.requestId})
    if (focus) input.focus()
  }
  function link(goal) {
    const {minutes,reportOnly}=value.settings
    return mutate('link',{id:goal.id,revision:goal.revision,minutes,reportOnly,requestId:nextId()})
  }
  return {input,update,refresh,mutate,arm,unarm,link,
    subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
    snapshot:()=>value}
}

export function runTitle(data) {
  const {goal:g,run:r}=data
  if (r.unsaved) return '记录未保存'
  if (r.end) return {complete:'目标已完成',ended:'已结束',replaced:'已更换目标',cleared:'目标已清除'}[r.end]
  if (r.expired) return '时间已到'
  if (g?.phase==='blocked') return g.roundsStarted>=g.maxGoalRounds?'轮次已用完':'目标受阻'
  if (g?.phase==='paused') return '已暂停'
  if (g?.activation!=='armed') return '待手动恢复'
  if (r.waiting) return '等待后台任务'
  return '持续模式'
}
export function jobOutcome(job) {
  if (job.state==='completed') {
    if (job.exitCode == null) return '已完成 · 无退出码'
    return (job.exitCode === 0 ? '通过' : '未通过')+' · 退出码 '+job.exitCode
  }
  return {unknown:'未确认',running:'运行中',failed:'未通过',stopping:'正在终止',killed:'已终止'}[job.state]
}
