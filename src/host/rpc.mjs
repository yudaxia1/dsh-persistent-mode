import { ENDPOINT, ControlError, ensure, isObject, isIdentifier, validate } from '../shared.mjs'

const MAX_BYTES = 64 * 1024
const bad = status => new Response(null,{status})

// Register an exact, owner-only DSH Connection route. Never use the public
// web server, a second listener, client tokens or the shared /api interceptor.
export async function handle(request, execute) {
  if (request.method !== 'POST') return bad(405)
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return bad(415)
  if (Number(request.headers.get('content-length')) > MAX_BYTES) return bad(413)
  let msg
  try {
    if (!request.body) return bad(400)
    const decoder = new TextDecoder('utf-8',{fatal:true})
    let n = 0, raw = ''
    for await (const chunk of request.body.values({preventCancel:true})) {
      n += chunk.byteLength
      if (n > MAX_BYTES) return bad(413)
      raw += decoder.decode(chunk, {stream:true})
    }
    msg = JSON.parse(raw + decoder.decode())
  } catch { return bad(400) }
  if (msg?.type !== 'client-request' || msg.method !== ENDPOINT ||
      typeof msg.rpcId !== 'string' || !msg.rpcId || msg.rpcId.length > 128) return bad(400)
  let result
  try {
    request.signal.throwIfAborted()
    ensure(isObject(msg.payload), '请求无效。')
    const {sessionId,action,input} = msg.payload
    ensure(isIdentifier(sessionId) && typeof action === 'string','无法识别当前会话。')
    validate(action, input)
    result = {ok:true, value:await execute(sessionId, action, input)}
  } catch (e) {
    result = {ok:false, error:{message: e instanceof ControlError ? e.message : '未确认操作结果，请检查原生目标和会话连接。'}}
  }
  return Response.json({type:'server-response',rpcId:msg.rpcId,result},{
    headers:{'cache-control':'no-store','x-content-type-options':'nosniff'},
  })
}

export function registerApi(ctx,execute) {
  ctx.effect(()=>ctx.connection.fetch.register({
    path:'/api/'+ENDPOINT, methods:['POST'], requestBody:'streaming',
    fetch:request=>handle(request,execute),
  }), 'persistent-lab.owner-api')
}
