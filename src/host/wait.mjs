import {randomUUID} from 'node:crypto'
import {isIdentifier} from '../shared.mjs'
import {openJob} from './events.mjs'

// Native wait_agent already reacts to next-step messages. Delegate once and
// fuse our optional early-return signal with the caller's cancellation.
export async function withWait(ctx,s,exec,next,now) {
  if (!s.inRound || s.record.end || s.record.pauseReason || !exec.signal) return next()
  const external=exec.name==='wait_agent'
  const args=exec.arguments
  if (!external && !(exec.name==='job_output' && args?.wait===true && isIdentifier(args.job_id))) return next()
  let job
  if (!external) {
    try { job=ctx.jobs.get(args.job_id,s.agent.id) } catch {return next()}
    if (job?.owner!==s.agent.id || !openJob(job.status)) return next()
  }
  const ms=args?.timeout_ms??30_000
  if (!Number.isSafeInteger(ms) || ms<1 || (external && (ms<10000 || ms>3600000))) return next()
  const start=now()
  const view={id:randomUUID(),type:external?'external':'job',jobId:external?null:args.job_id,
    start,until:Math.min(s.record.deadline,start+Math.min(ms,external?3600000:600000))}
  const local=new AbortController()
  const prior=exec.signal
  const entry={view,local,callId:exec.callId}
  s.waits.set(view.id,entry)
  try {
    exec.signal=AbortSignal.any([prior,local.signal])
    return await next()
  } finally {
    exec.signal=prior
    s.waits.delete(view.id)
    if (s.waiting?.callId===exec.callId) s.waiting=null
  }
}

export function wake(s,id) {
  const entry=s.waits.get(id)
  if (!entry || entry.local.signal.aborted) return false
  s.manualWakes.add(entry.callId)
  entry.local.abort(new DOMException('用户点击了立即检查。只结束本次等待，请核对最新状态，勿重启作业。','AbortError'))
  return true
}

export function cancelWaits(s) {
  for (const {local} of s.waits.values()) local.abort(new DOMException('本次等待已停止。','AbortError'))
  s.waits.clear()
  s.waiting=null
}
