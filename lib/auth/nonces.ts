import 'server-only'
import { keccak256, toHex } from 'viem'
import { getRedis } from '@/lib/redis'

type Challenge = { origin: string; issuedAt: number }
const local = new Map<string, Challenge>()
const key = (nonce: string) => `siwe:issued:${keccak256(toHex(nonce))}`
function challenge(value: unknown): Challenge | null {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value
    return parsed && typeof parsed.origin === 'string' && Number.isSafeInteger(parsed.issuedAt)
      ? (parsed as Challenge)
      : null
  } catch {
    return null
  }
}
export async function issueNonce(nonce: string, origin: string): Promise<void> {
  const value: Challenge = { origin, issuedAt: Date.now() }
  const redis = getRedis()
  if (redis) {
    if ((await redis.set(key(nonce), JSON.stringify(value), { nx: true, ex: 600 })) !== 'OK')
      throw new Error('A sign-in challenge could not be issued.')
    return
  }
  if (process.env.NODE_ENV === 'production')
    throw new Error('Durable sign-in challenges are unavailable.')
  for (const [stored, item] of local) if (item.issuedAt < Date.now() - 600_000) local.delete(stored)
  if (local.size >= 4096) throw new Error('Too many local sign-in challenges.')
  local.set(key(nonce), value)
}
export async function consumeNonce(nonce: string, origin: string): Promise<boolean> {
  const redis = getRedis()
  let value: Challenge | null
  if (redis)
    value = challenge(
      await redis.eval(
        `local value = redis.call('GET', KEYS[1]); if value then redis.call('DEL', KEYS[1]); end; return value`,
        [key(nonce)],
        []
      )
    )
  else {
    if (process.env.NODE_ENV === 'production')
      throw new Error('Durable sign-in challenges are unavailable.')
    value = local.get(key(nonce)) ?? null
    local.delete(key(nonce))
  }
  return (
    !!value &&
    value.origin === origin &&
    value.issuedAt <= Date.now() &&
    value.issuedAt >= Date.now() - 600_000
  )
}
