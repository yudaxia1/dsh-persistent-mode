// Test-only bounds for the CSV task or one fixed node:test command. Never bundled.
import {setTimeout as sleep} from 'node:timers/promises'
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {orders} from '../local-profile.mjs'
import {basename, resolve} from 'node:path'
export const name = 'lab-flash-bounds'
export const inject = ['tools','goals','workingDirectory']
export function apply(ctx) {
  let steps=0,tests=0,waits=0
  const strict=process.env.LAB_STRICT_CHECK==='1'
  const team=process.env.LAB_TEAM_CHECK==='1'
  const active=new Set()
  const budgets=new Map()
  if (team) {
    // A change made by the test driver between the lead's read and its
    // completion attempt. Never expose a write tool to any model.
    if (process.env.LAB_ORDER_DRIFT==='1') {
      const file=resolve(process.cwd(),'deepseek-harness/default-workspace/orders.csv')
      const wrong=orders.replace('A16,paid,23.00','A16,paid,22.99')
      let attempt
      ctx.on('tools/pre-execute',async(exec,next)=>{
        const decision=await next()
        if (decision.kind==='allow' && !attempt && exec.name==='update_goal' && exec.arguments?.action==='complete' &&
            exec.agent?.session.header?.origin!=='subagent' && readFileSync(file,'utf8')===orders) {
          attempt=exec.token
          writeFileSync(file,wrong)
          console.log('LAB introduced one-cent difference')
        }
        return decision
      })
      ctx.on('tools/result',(exec,result)=>{
        if (attempt && exec.token===attempt && result.isError && result.error?.message?.includes('独立审查发现问题') &&
            readFileSync(file,'utf8')===wrong) {
          writeFileSync(file,orders)
          console.log('LAB corrected after rejected completion')
        }
      })
    }
    ctx.on('subagent/start',info=>{
      active.add(info.id)
      console.log('LAB child start',info.provider,info.local,active.size)
    })
    ctx.on('subagent/end',info=>{
      active.delete(info.id)
      console.log('LAB child end',info.stopReason,active.size)
    })
  }
  ctx.on('agent/pre-step', async ({agent,modelSelection,signal},next)=>{
    if (team) {
      const child=agent.session.header?.origin==='subagent'
      const n=1+(budgets.get(agent.id)??0)
      budgets.set(agent.id,n)
      if (process.env.LAB_ALLOW_FLASH!=='1' || n>(child?6:7) || ++steps>22 ||
          modelSelection.provider!=='deepseek-official' || modelSelection.model!=='deepseek-flash') {
        if (!child) ctx.goals.disarm(agent)
        return {kind:'reject'}
      }
      return next()
    }
    if (strict && process.env.LAB_ALLOW_FLASH==='0' && !steps++) {
      try {
        const g=ctx.goals.get(agent)
        let seq=0
        const call=async(name,args)=>(await ctx.tools.execute({agent,signal,calls:[{id:'probe-'+ ++seq,
          type:'tool_call',name,arguments:JSON.stringify(args)}]})).results[0].result
        const expectDenial=async()=>{
          const rejected=await call('update_goal',{goal_id:g.id,revision:g.revision,action:'complete'})
          if (!rejected.isError || !rejected.error.message.includes('严格验收')) throw new Error('missing strict completion denial')
        }
        const run=async(code)=>{
          const r=await call(process.platform==='win32'?'pwsh':'bash',
            {command:'node --test --test-isolation=none',description:'Verify the isolated test project'})
          if (r.isError || r.value.exitCode!==code) throw new Error('unexpected test exit status '+(r.value?.exitCode??'unknown'))
        }
        const sync=async stage=>{
          // The browser harness owns the sample files. After it observes the
          // persisted check, it changes one input and confirms via a marker.
          console.log('LAB STAGE '+stage)
          for(let i=0;i<200;i++) {
            if (existsSync(resolve(process.cwd(),'ack-'+stage))) return
            await sleep(50,undefined,{signal})
          }
          throw new Error('test fixture did not confirm '+stage)
        }
        await run(1)
        await expectDenial()
        await sync('failed')
        await run(0)
        await sync('passed')
        await expectDenial()
        console.log('LAB STAGE paused')
      } catch (error) {console.log('LAB PREFLIGHT ERROR',String(error.message).slice(0,190))}
      ctx.goals.disarm(agent)
      return {kind:'reject'}
    }
    if (process.env.LAB_ALLOW_FLASH!=='1' || ++steps>7 || modelSelection.provider!=='deepseek-official' || modelSelection.model!=='deepseek-flash') {
      ctx.goals.disarm(agent)
      return {kind:'reject'}
    }
    return next()
  })
  ctx.tools.guard(exec=>{
    if (team) {
      if (exec.name==='subagent' && !exec.agent?.session.header?.parentSession) return
      if (exec.name==='structured_output' && exec.agent?.session.header?.origin==='subagent') return
    }
    if (exec.name==='get_goal') return
    if (exec.name==='update_goal' && ['complete','blocked'].includes(exec.arguments?.action)) return
    if (strict) {
      const a=exec.arguments
      if (exec.name==='wait_agent' && a?.timeout_ms===30000 && ++waits===1) return
      if (['pwsh','bash'].includes(exec.name) && a?.command==='node --test --test-isolation=none' &&
        !a.workdir && !a.run_in_background && !a.sandbox_permissions && !a.justification &&
        !exec.host && exec.agent && !ctx.workingDirectory.host(exec.agent.session) &&
        resolve(ctx.workingDirectory.get(exec.agent.session))===resolve(process.cwd(),'deepseek-harness/default-workspace') &&
        ++tests<=2) return
      return '仅允许在默认工作区前台执行 node --test --test-isolation=none、一次 30 秒的 wait_agent 和查询、提交目标。'
    }
    if (exec.name==='read') {
      const path=exec.arguments?.file_path
      const root=resolve(process.cwd(),'deepseek-harness','default-workspace')
      if (typeof path==='string' && basename(path)==='orders.csv' && resolve(root,path)===resolve(root,'orders.csv')) return
    }
    return '本次验收仅允许读取临时订单文件、查询目标及报告完成或受阻。'
  })
}
