import {spec} from './domain.mjs'
import {controller} from './control.mjs'
import {registerApi} from './rpc.mjs'

export const name = 'persistent-lab'
export const inject = ['agents','goals','jobs','connection','sessionController','sessions','tools','systemPrompt','storageDomain','workingDirectory']

export async function apply(ctx) {
  const domain = await ctx.storageDomain.open(spec)
  const host = controller(ctx,domain.table('runs'))
  ctx.effect(()=>async()=>{
    await host.close()
    await domain.close()
  }, 'persistent-lab.lifecycle')
  ctx.on('agent/created',({agent})=>{host.restore(agent)})
  ctx.on('agent/disposed',host.release)
  ctx.on('goal/changed',host.changedGoal)
  ctx.on('goal/activation-changed',host.activation)
  ctx.on('session/event',host.sessionEvent)
  ctx.on('agent/inbox/inserted',host.steer)
  ctx.on('agent/inbox/claimed',event=>{host.claimed(event)})
  ctx.on('agent/pre-step',host.beforeStep)
  ctx.tools.guard(host.guard)
  ctx.on('tools/execute',host.aroundTool)
  ctx.on('tools/result',host.onResult)
  ctx.systemPrompt.context({name:'persistent-lab',order:750,required:true,interpolate:false,text:host.prompt})
  registerApi(ctx, host.execute)
}
