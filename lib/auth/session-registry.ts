import 'server-only'
import { getRedis } from '@/lib/redis'

const lifetimeSeconds = 7 * 24 * 60 * 60
const local = new Map<string, number>()

async function sessionKey(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return 'siwe:session:v1:' + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

// A missing entry cannot authorize a production request, including after eviction.
export async function activateWalletSession(token: string): Promise<void> {
  const key = await sessionKey(token)
  if (process.env.NODE_ENV === 'production') {
    const redis = getRedis()
    if (!redis || await redis.set(key, 'active', { nx: true, ex: lifetimeSeconds }) !== 'OK')
      throw new Error('Durable session registration is unavailable.')
    return
  }
  for (const [stored, expires] of local) if (expires <= Date.now()) local.delete(stored)
  if (local.size >= 4096) throw new Error('Local session capacity reached.')
  local.set(key, Date.now() + lifetimeSeconds * 1000)
}

export async function walletSessionActive(token: string): Promise<boolean> {
  try {
    const key = await sessionKey(token)
    if (process.env.NODE_ENV !== 'production') {
      const expires = local.get(key)
      return expires !== undefined && expires > Date.now()
    }
    return (await getRedis()?.get(key)) === 'active'
  } catch {
    return false
  }
}

export async function revokeWalletSession(token: string): Promise<void> {
  const key = await sessionKey(token)
  if (process.env.NODE_ENV === 'production') {
    const redis = getRedis()
    if (!redis) throw new Error('Durable session revocation is unavailable.')
    const deleted = await redis.del(key)
    if (deleted !== 0 && deleted !== 1) throw new Error('Session revocation outcome is unavailable.')
  } else {
    local.delete(key)
  }
}
