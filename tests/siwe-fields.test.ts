import { describe, expect, it } from 'vitest'
import { createSiweMessage } from 'viem/siwe'
import { validateSignInMessage } from '@/lib/auth/siwe'

const now = Date.UTC(2026, 11, 9, 12)
const nonce = 'shipyardTestNonce123'
const base = {
  domain: 'example.test',
  address: '0x1111111111111111111111111111111111111111' as const,
  uri: 'https://example.test',
  version: '1' as const,
  chainId: 61999,
  nonce,
  issuedAt: new Date(now),
  expirationTime: new Date(now + 600_000),
}
describe('SIWE message scope and time', () => {
  it('accepts a current challenge with matching origin and fields', () => {
    expect(
      validateSignInMessage(createSiweMessage(base), nonce, 'https://example.test', now)
    ).toMatchObject({ address: base.address, chainId: 61999 })
  })
  it.each([
    { domain: 'attacker.test' },
    { uri: 'https://attacker.test' },
    { nonce: 'anotherNonce123' },
    { issuedAt: new Date(now - 601_000) },
    { issuedAt: new Date(now + 60_000) },
    { expirationTime: new Date(now - 1) },
    { notBefore: new Date(now + 1) },
  ])('rejects mismatched or stale fields: %j', (change) => {
    expect(() =>
      validateSignInMessage(
        createSiweMessage({ ...base, ...change }),
        nonce,
        'https://example.test',
        now
      )
    ).toThrow()
  })
})
