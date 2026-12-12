import { getRedis } from './redis'

// Shared fixed-window rate limiter. Uses Upstash Redis when configured so the
// limit is global across instances. Sensitive and cost-bearing callers request
// durable enforcement and fail closed when Redis is unavailable. Best-effort
// public telemetry may use the bounded per-instance fallback.

export type RateResult = { allowed: boolean; remaining: number; retryAfter: number; unavailable?: boolean }

const memory = new Map<string, { count: number; resetAt: number }>()

function memoryLimit(key: string, limit: number, windowSeconds: number): RateResult {
  const now = Date.now()
  const entry = memory.get(key)
  if (!entry || now > entry.resetAt) {
    if (memory.size >= 4096) {
      for (const [storedKey, stored] of memory) if (stored.resetAt <= now) memory.delete(storedKey)
      if (memory.size >= 4096) memory.delete(memory.keys().next().value!)
    }
    memory.set(key, { count: 1, resetAt: now + windowSeconds * 1000 })
    return { allowed: true, remaining: limit - 1, retryAfter: windowSeconds }
  }
  entry.count++
  return {
    allowed: entry.count <= limit,
    remaining: Math.max(0, limit - entry.count),
    retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
  }
}

/**
 * Increment the counter for `key` and report whether it is within `limit` for the
 * current window. Increment and expiry are one atomic Redis operation.
 */
export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  options: { requireDurable?: boolean } = {}
): Promise<RateResult> {
  const redis = getRedis()
  const unavailable = () => options.requireDurable ? { allowed: false, remaining: 0, retryAfter: 30, unavailable: true } : memoryLimit(key, limit, windowSeconds)
  if (!redis) return unavailable()
  try {
    const redisKey = `ratelimit:${key}`
    const result: unknown = await redis.eval(`local count = redis.call('INCR', KEYS[1]); local ttl = redis.call('TTL', KEYS[1]); if count == 1 or ttl < 0 then redis.call('EXPIRE', KEYS[1], ARGV[1]); ttl = tonumber(ARGV[1]); end; return {count, ttl}`, [redisKey], [windowSeconds])
    if (!Array.isArray(result) || result.length !== 2) throw new Error('Invalid rate-limit response')
    const [count, ttl] = result
    if (!Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(ttl)) throw new Error('Invalid rate-limit response')
    const retryAfter = Math.max(1, ttl)
    return { allowed: count <= limit, remaining: Math.max(0, limit - count), retryAfter }
  } catch {
    return unavailable()
  }
}

/**
 * The real client IP. Cloudflare supplies `CF-Connecting-IP`; on Vercel the edge appends the true client IP as the LAST
 * `x-forwarded-for` entry and mirrors it in `x-real-ip`, so neither is spoofable
 * by a client-supplied header: unlike the leftmost `x-forwarded-for` value, which
 * the client controls. Prefer `x-real-ip`, then the last forwarded entry.
 */
export function getClientIp(req: Request): string {
  const cloudflareIp = req.headers.get('cf-connecting-ip')?.trim()
  if (cloudflareIp) return cloudflareIp
  const realIp = req.headers.get('x-real-ip')?.trim()
  if (realIp) return realIp
  const xff = req.headers.get('x-forwarded-for')
  if (xff) {
    const parts = xff.split(',').map((s) => s.trim()).filter(Boolean)
    if (parts.length) return parts[parts.length - 1]
  }
  return 'unknown'
}
