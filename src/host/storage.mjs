import {setTimeout as wait} from 'node:timers/promises'

const delays=[4,8,16,32,48,80,120,160]

// DSH's Windows JSON backend publishes with an atomic rename. A concurrent
// reader may briefly lock the destination. Retry only this failed publication
// inside the existing per-session write queue, with the same frozen-in-time
// metadata. Never retry a model request, a tool, a flush, or a generic error.
export async function writeSnapshot(table,key,snapshot,platform=process.platform,delay=wait) {
  for (let i=0;;i++) {
    try {return await table.put(key,snapshot)}
    catch (error) {
      if (platform!=='win32' || error?.syscall!=='rename' ||
          !['EPERM','EBUSY','EACCES'].includes(error.code) || i>=delays.length) throw error
      await delay(delays[i])
    }
  }
}
