import 'server-only'
import { getRedis } from '@/lib/redis'
import { RequestError } from '@/lib/server/http'
import { isCapability, type RegisteredParameters } from './registered'
import { decodeEnvelope } from './protocol'

const TTL = 600
const key = (id: string) => `handoff:v2:${id}`
export function newCapability() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}
async function digest(value: string) {
  const bytes = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  )
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
function store() {
  const redis = getRedis()
  if (!redis)
    throw new RequestError(
      503,
      'Registered handoff requires durable storage. Use the documented manual recovery flow.'
    )
  return redis
}
export async function registerHandoff(parameters: RegisteredParameters) {
  const id = newCapability(),
    reviewToken = newCapability(),
    pollToken = newCapability()
  const expiresAt = Date.now() + TTL * 1000
  const record = JSON.stringify({ v: 2, id, parameters, expiresAt })
  const result = await store().eval(
    `if redis.call('EXISTS',KEYS[1])==1 then return 0 end
     redis.call('HSET',KEYS[1],'review',ARGV[1],'poll',ARGV[2],'record',ARGV[3],'status','review')
     redis.call('EXPIRE',KEYS[1],600); return 1`,
    [key(id)],
    [await digest(reviewToken), await digest(pollToken), record]
  )
  if (Number(result) !== 1)
    throw new RequestError(503, 'A handoff request could not be registered. Retry.')
  return { v: 2, id, reviewToken, pollToken, expiresAt }
}
export async function accessHandoff(
  operation: string,
  id: unknown,
  token: unknown,
  payload?: unknown
) {
  if (!isCapability(id) || !isCapability(token))
    throw new RequestError(400, 'Provide a valid request identifier and capability.')
  const redis = store(),
    tokenHash = await digest(token)
  if (operation === 'review') {
    const record = await redis.eval(
      `if redis.call('HGET',KEYS[1],'review')~=ARGV[1] then return nil end
      if redis.call('HGET',KEYS[1],'status')~='review' then return 'unavailable' end
      return redis.call('HGET',KEYS[1],'record')`,
      [key(id)],
      [tokenHash]
    )
    if (!record || record === 'unavailable')
      throw new RequestError(
        409,
        'This request is expired, unavailable, or already in progress. Check the caller’s receipt before creating another request.'
      )
    return typeof record === 'string' ? JSON.parse(record) : record
  }
  if (operation === 'claim') {
    const ticket = newCapability()
    const claimed = await redis.eval(
      `if redis.call('HGET',KEYS[1],'review')~=ARGV[1] or redis.call('HGET',KEYS[1],'status')~='review' then return 0 end
      redis.call('HSET',KEYS[1],'status','claimed','claim',ARGV[2]); return 1`,
      [key(id)],
      [tokenHash, await digest(ticket)]
    )
    if (Number(claimed) !== 1)
      throw new RequestError(
        409,
        'This request expired or was already claimed. Check its outcome before retrying an action.'
      )
    return { ticket }
  }
  if (operation === 'complete') {
    if (typeof payload !== 'string' || payload.length > 16384)
      throw new RequestError(400, 'Provide a bounded public result envelope.')
    const envelope = decodeEnvelope(payload)
    if (!envelope || envelope.state !== id)
      throw new RequestError(400, 'The result does not match this request.')
    const stored = await redis.eval(
      `if redis.call('HGET',KEYS[1],'claim')~=ARGV[1] or redis.call('HGET',KEYS[1],'status')~='claimed' then return 0 end
      local record=cjson.decode(redis.call('HGET',KEYS[1],'record'))
      if record.parameters.action~=ARGV[3] then return -1 end
      redis.call('HSET',KEYS[1],'status','done','result',ARGV[2]); redis.call('HDEL',KEYS[1],'record','review','claim'); return 1`,
      [key(id)],
      [tokenHash, payload, envelope.action]
    )
    if (Number(stored) !== 1)
      throw new RequestError(
        409,
        'The result could not be stored for this request. Preserve the manual receipt and verify its transaction independently.'
      )
    return { stored: true }
  }
  if (operation === 'poll') {
    const result = await redis.eval(
      `if redis.call('HGET',KEYS[1],'poll')~=ARGV[1] then return 'unavailable' end
      local status=redis.call('HGET',KEYS[1],'status')
      if status=='consumed' then return 'consumed' end
      if status~='done' then return 'pending' end
      local result=redis.call('HGET',KEYS[1],'result')
      redis.call('HSET',KEYS[1],'status','consumed'); redis.call('HDEL',KEYS[1],'result'); return result`,
      [key(id)],
      [tokenHash]
    )
    if (!result || result === 'unavailable' || result === 'consumed')
      throw new RequestError(410, 'This result is expired, unavailable, or already consumed.')
    return result === 'pending'
      ? { status: 'pending' }
      : {
          status: 'result',
          payload: result,
          verification:
            'Transport receipt only. Independently verify network, environment, sender, target, calldata, execution, and finality before trusting the result.'
        }
  }
  throw new RequestError(400, 'Choose a supported registered handoff operation.')
}
