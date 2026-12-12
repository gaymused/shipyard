import { afterEach, describe, expect, it } from 'vitest'
import { hashWallet, walletHashEpoch } from '@/lib/analytics/hashWallet'

const original = process.env.ANALYTICS_SALT
afterEach(() => {
  if (original === undefined) delete process.env.ANALYTICS_SALT
  else process.env.ANALYTICS_SALT = original
})
describe('analytics hash configuration epochs', () => {
  it('does not attribute addresses without a salt', () => {
    delete process.env.ANALYTICS_SALT
    expect(hashWallet('0xabc')).toBeNull()
    expect(walletHashEpoch()).toBeNull()
  })
  it('identifies a configuration discontinuity without rewriting historical hashes', () => {
    process.env.ANALYTICS_SALT = 'qualification-epoch-one'
    const previousHash = hashWallet('0xABC'),
      previousEpoch = walletHashEpoch()
    expect(hashWallet('0xabc')).toBe(previousHash)
    expect(previousEpoch).toMatch(/^[0-9a-f]{16}$/)
    process.env.ANALYTICS_SALT = 'qualification-epoch-two'
    expect(hashWallet('0xabc')).not.toBe(previousHash)
    expect(walletHashEpoch()).not.toBe(previousEpoch)
    expect(walletHashEpoch()).not.toContain('qualification')
  })
})
