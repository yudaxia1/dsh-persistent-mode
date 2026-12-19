import * as z from 'zod/mini'

// One metadata record per session. Goal text, attachments, prompts, output,
// arguments, paths and credentials stay in DSH's own session storage.
const job = z.object({
  id:z.string(), kind:z.string(), startedAt:z.int(),
  state:z.enum(['running','stopping','completed','failed','killed','unknown']),
  exitCode:z.nullable(z.int()), seq:z.int(),
})
const item = z.object({
  seq:z.int(), name:z.string(), round:z.int(), ok:z.boolean(),
  manualWake:z.optional(z.boolean()),
})
const check = z.object({
  id:z.string(), state:z.enum(['missing','running','passed','failed','stale','unknown']),
  seq:z.nullable(z.int()), jobId:z.nullable(z.string()), exitCode:z.nullable(z.int()),
  round:z.int(), revision:z.int(), attempts:z.int(),
})
const member = z.object({
  role:z.enum(['analysis','risk','review']),
  state:z.enum(['running','pass','issues','uncertain','failed','denied','limit','timeout','stopped','stale']),
  steps:z.int(),tokens:z.int(),cacheRead:z.int(),reads:z.int(),denied:z.int(),
  criteria:z.optional(z.int()),differences:z.optional(z.int()),
})
const team = z.object({
  mode:z.enum(['team','review']), members:z.array(member),
  problem:z.nullable(z.enum(['unavailable','capacity','workspace','changed','interrupted','limit','unverified','issues','readonly'])),
})
export const recordSchema = z.object({
  requestId:z.string(), runId:z.string(), goalId:z.string(),
  start:z.int(), deadline:z.int(), reportOnly:z.boolean(),
  end:z.nullable(z.enum(['ended','complete','replaced','cleared'])),
  stoppedAt:z.nullable(z.int()),
  evidence:z.array(item), jobs:z.array(job),
  repeated:z.boolean(), adjusted:z.int(), round:z.int(),
  revision:z.int(), cap:z.int(),
  // Additive fields let an existing 0.1 store open without a destructive migration.
  checks:z.optional(z.array(check)), denied:z.optional(z.int()),
  pauseReason:z.optional(z.nullable(z.enum(['repeat','verification','review']))),
  team:z.optional(team),
  failures:z.optional(z.int()), failedTool:z.optional(z.nullable(z.string())),
  steps:z.optional(z.int()), tokens:z.optional(z.int()), cacheRead:z.optional(z.int()),
})
export const spec = {
  name:'persistent_lab', version:1, layout:'per-record',
  tables:{runs:{valueSchema:recordSchema}},
}
