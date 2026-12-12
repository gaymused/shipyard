import { afterEach, describe, expect, it, vi } from 'vitest'
import { isAdminWalletSession } from '@/lib/auth/admin'
const address = `0x${'1'.repeat(40)}`
afterEach(() => vi.unstubAllEnvs())
describe('contract-wallet administrator chain binding', () => {
  it('does not turn a bare address allowlist into cross-chain contract authority', () => {
    vi.stubEnv('ADMIN_WALLETS', address)
    vi.stubEnv('ADMIN_CONTRACT_WALLETS', '')
    expect(isAdminWalletSession({ address, verification: 'eoa', chainId: 61999 })).toBe(true)
    expect(isAdminWalletSession({ address, verification: 'contract', chainId: 61999 })).toBe(false)
    expect(isAdminWalletSession({ address })).toBe(false)
  })
  it('requires the exact explicitly configured contract-wallet chain', () => {
    vi.stubEnv('ADMIN_CONTRACT_WALLETS', `61999:${address}`)
    expect(isAdminWalletSession({ address, verification: 'contract', chainId: 61999 })).toBe(true)
    expect(isAdminWalletSession({ address, verification: 'contract', chainId: 61997 })).toBe(false)
    expect(isAdminWalletSession({ address, verification: 'contract' })).toBe(false)
    expect(isAdminWalletSession({ address, verification: 'eoa', admin: true })).toBe(false)
  })
})
