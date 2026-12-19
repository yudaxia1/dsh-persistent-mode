import {controller} from '../src/host/control.mjs'
import {recordSchema} from '../src/host/domain.mjs'
import {DEFAULTS} from '../src/shared.mjs'
import {resolve} from 'node:path'

export function mockHost() {
  let now=1000, nextTimer=0, nextGoal=0, seq=0
  const timers=new Map(), records=new Map(), agents=new Map(), jobs=new Map()
  const effects=[]
  const watchers=new Set()
  const workspace=resolve('example-project')
  const clock={
    now:()=>now,
    watch:(_dir,dirty)=>{watchers.add(dirty);return ()=>watchers.delete(dirty)},
    set:(fn,delay)=>{
      timers.set(++nextTimer,{fn,at:now+delay})
      return nextTimer
    },
    clear:key=>timers.delete(key),
    advance(ms) {
      now+=ms
      for (const [id,{fn,at}] of [...timers]) if (at<=now && timers.delete(id)) fn()
    },
  }
  const table={
    get:id=>records.get(id),
    async put(id,row) {records.set(id,recordSchema.parse(row))},
  }
  const ctx={
    agents,
    workingDirectory:{get:()=>workspace,host:()=>undefined},
    sessionController:{resolveAgent:async id=>({agent:agents.get(id)})},
    sessions:{flush:async()=>true},
    tools:{get:()=>({})},
    jobs:{
      get:id=>jobs.get(id),
      kill:(id,who)=>{effects.push(['kill',id,who]);jobs.get(id).status='stopping';return 'requested'},
    },
    goals:{
      get:a=>a.goal&&{...a.goal},
      create(a,{objective,maxGoalRounds}){
        effects.push(['create',a.id])
        a.goal={id:'goal-'+(++nextGoal),revision:1,objective,maxGoalRounds,roundsStarted:0,phase:'active',activation:'armed'}
        host.changedGoal({agent:a})
        return {...a.goal}
      },
      pause(a,ref){return change(a,ref,{phase:'paused',activation:'disarmed'})},
      block(a,ref,reason){return change(a,ref,{phase:'blocked',activation:'disarmed',blockedReason:reason})},
      disarm(a){effects.push(['disarm',a.id]);a.goal.activation='disarmed';return {...a.goal}},
    },
  }
  let host=controller(ctx,table,clock)
  function change(a,ref,data) {
    if (a.goal.id!==ref.id || a.goal.revision!==ref.revision) throw new Error('stale')
    effects.push([data.phase||'edit',a.id])
    a.goal={...a.goal,...data,revision:ref.revision+1}
    host.changedGoal({agent:a})
    return {...a.goal}
  }
  const agent=(id='session-A')=>{
    const inbox={nextTurn:[],nextStep:[],prepend:(_,m)=>inbox.nextStep.unshift(m)}
    const a={id,status:'idle',session:{id,header:{origin:'user'}},inbox}
    agents.set(id,a)
    return a
  }
  const first=agent()
  const issue=(action,input={},a=first)=>host.execute(a.id,action,input)
  const start=async(input={},a=first)=>{
    const {objective='复查测试结果',...settings}=input
    const view=await issue('arm',{...DEFAULTS,requestId:'request-1',...settings},a)
    if (!view.armed) return view
    const message={id:'first',source:{kind:'user',rpcId:'owner-1'},content:[{type:'text',text:objective}]}
    const initialized=await host.claimed({agent:a,message})
    if (!initialized) throw new Error('保存未获确认')
    event('user/message',message,a)
    rest(a)
    return status(a)
  }
  const status=(a=first)=>issue('status',{},a)
  const event=(type,data,a=first)=>host.sessionEvent(a.session,{seq:++seq,type,data})
  const round=(n=1,a=first)=>{
    a.status='running'
    a.goal.roundsStarted=n
    event('user/message',{source:{kind:'goal',goalId:a.goal.id,revision:a.goal.revision,round:n}},a)
  }
  const rest=(a=first)=>{event('turn/end',{},a);a.status='idle'}
  const keys=async(a=first)=>{
    const {run,goal}=await status(a)
    return {runId:run.runId,id:goal.id,revision:goal.revision}
  }
  return {
    get host(){return host},first,agent,records,clock,timers,table,jobs,effects,ctx,start,status,keys,issue,event,round,rest,workspace,watchers,
    change:(data,a=first)=>change(a,a.goal,data),
    async restart(){await host.close(); host=controller(ctx,table,clock)},
  }
}

export const human=text=>({id:'steer',source:{kind:'user'},content:[{type:'text',text}]})
