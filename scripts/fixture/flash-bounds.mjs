// Test-only safety bounds for one live, read-only example. Never bundled.
import {basename, resolve} from 'node:path'
export const name = 'lab-flash-bounds'
export const inject = ['tools','goals']
export function apply(ctx) {
  let steps=0
  ctx.on('agent/pre-step', async ({agent,modelSelection},next)=>{
    if (process.env.LAB_ALLOW_FLASH!=='1' || ++steps>7 || modelSelection.provider!=='deepseek-official' || modelSelection.model!=='deepseek-flash') {
      ctx.goals.disarm(agent)
      return {kind:'reject'}
    }
    return next()
  })
  ctx.tools.guard(exec=>{
    if (exec.name==='get_goal') return
    if (exec.name==='update_goal' && ['complete','blocked'].includes(exec.arguments?.action)) return
    if (exec.name==='read') {
      const path=exec.arguments?.file_path
      const root=resolve(process.cwd(),'deepseek-harness','default-workspace')
      if (typeof path==='string' && basename(path)==='orders.csv' && resolve(root,path)===resolve(root,'orders.csv')) return
    }
    return '本次验收仅允许读取临时订单文件、查询目标及报告完成或受阻。'
  })
}
