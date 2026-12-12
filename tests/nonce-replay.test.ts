import { describe, expect, it, vi } from 'vitest'
vi.mock('@/lib/redis', () => ({ getRedis: () => null }))
import { issueNonce, consumeNonce } from '@/lib/auth/nonces'

describe('issued sign-in challenges', () => {
  it('allows exactly one consume under concurrent verification', async () => {
    const nonce = crypto.randomUUID().replaceAll('-', '')
    await issueNonce(nonce, 'https://example.test')
    const claims = await Promise.all(
      Array.from({ length: 16 }, () => consumeNonce(nonce, 'https://example.test'))
    )
    expect(claims.filter(Boolean)).toHaveLength(1)
  })
  it('rejects a challenge that was never issued and a different origin', async () => {
    expect(await consumeNonce(crypto.randomUUID(), 'https://example.test')).toBe(false)
    const nonce = crypto.randomUUID().replaceAll('-', '')
    await issueNonce(nonce, 'https://example.test')
    expect(await consumeNonce(nonce, 'https://attacker.test')).toBe(false)
  })
})
