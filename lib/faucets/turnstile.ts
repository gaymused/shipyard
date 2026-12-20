import 'server-only'
import { sha256, toHex } from 'viem'
import { getRedis } from '@/lib/redis'

const endpoint = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
const tokenLifetimeMs = 300_000

interface TokenStore {
  set(key: string, value: string, options: { nx: true; ex: number }): Promise<unknown>
}

/** Matches claimAdmission's captcha callback. Reserving first prevents parallel
 * Siteverify successes during provider redemption convergence. An uncertain
 * result consumes the token and requires a new user challenge. */
export function faucetTurnstileVerifier(dependencies: {
  store: () => TokenStore | null
  secret: () => string | undefined
  hostname: () => string | undefined
  fetch?: typeof fetch
  now?: () => number
}) {
  const read = dependencies.fetch ?? globalThis.fetch
  const now = dependencies.now ?? Date.now
  return async (token: string, expected: { action: 'faucet-claim'; hostname: string }): Promise<boolean> => {
    try {
      const secret = dependencies.secret()?.trim(), hostname = dependencies.hostname()?.trim()
      const started = now()
      if (typeof token !== 'string' || token.length === 0 || token.length > 2048 || /[\s\x00-\x1f\x7f]/.test(token) ||
          !secret || secret.length > 4096 || /[\r\n]/.test(secret) || !hostname ||
          !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(hostname) ||
          hostname.length > 253 || expected.action !== 'faucet-claim' || expected.hostname !== hostname ||
          !Number.isSafeInteger(started) || started < 0) return false
      const store = dependencies.store()
      if (!store || await store.set(`shipyard:faucet:turnstile:v1:${sha256(toHex(token))}`, 'consumed', { nx: true, ex: 360 }) !== 'OK') return false
      const response = await read(endpoint, {
        method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ secret, response: token }),
      })
      if (!response.ok || !response.body) return false
      const reader = response.body.getReader(), decoder = new TextDecoder()
      let body = '', bytes = 0
      try {
        for (;;) {
          const next = await reader.read()
          if (next.done) break
          bytes += next.value.length
          if (bytes > 16384) return false
          body += decoder.decode(next.value, { stream: true })
        }
        body += decoder.decode()
      } finally { await reader.cancel().catch(() => {}) }
      const value = JSON.parse(body)
      const finished = now()
      if (!value || typeof value !== 'object' || Array.isArray(value) || value.success !== true ||
          value.action !== expected.action || value.hostname !== hostname ||
          (value['error-codes'] !== undefined && (!Array.isArray(value['error-codes']) || value['error-codes'].length !== 0)) ||
          typeof value.challenge_ts !== 'string' || !Number.isSafeInteger(finished) || finished < started || finished - started > 8000) return false
      const issuedAt = Date.parse(value.challenge_ts)
      return Number.isSafeInteger(issuedAt) && issuedAt >= 0 && issuedAt <= started + 30000 && finished - issuedAt < tokenLifetimeMs
    } catch { return false }
  }
}

export const verifyFaucetTurnstile = faucetTurnstileVerifier({
  store: getRedis,
  secret: () => process.env.FAUCET_TURNSTILE_SECRET,
  hostname: () => process.env.FAUCET_TURNSTILE_HOSTNAME,
})
