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
})
export const recordSchema = z.object({
  requestId:z.string(), runId:z.string(), goalId:z.string(),
  start:z.int(), deadline:z.int(), reportOnly:z.boolean(),
  end:z.nullable(z.enum(['ended','complete','replaced','cleared'])),
  stoppedAt:z.nullable(z.int()),
  evidence:z.array(item), jobs:z.array(job),
  repeated:z.boolean(), adjusted:z.int(), round:z.int(),
  revision:z.int(), cap:z.int(),
})
export const spec = {
  name:'persistent_lab', version:1, layout:'per-record',
  tables:{runs:{valueSchema:recordSchema}},
}
