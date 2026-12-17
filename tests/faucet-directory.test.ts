import { describe, expect, it } from 'vitest'
import { FAUCET_PROVIDERS } from '@/lib/faucets/providers'

describe('source-verified external faucet directory', () => {
  it('covers the eight requested testing environments with unique providers', () => {
    expect(new Set(FAUCET_PROVIDERS.map(provider => provider.id)).size).toBe(8)
    expect(FAUCET_PROVIDERS.map(provider => provider.blockchainId).sort()).toEqual([
      'genlayer-testnet', 'studionet', 'base-sepolia', 'ethereum-sepolia', 'arbitrum-sepolia', 'solana-devnet', 'bnb-testnet', 'xlayer-testnet'
    ].sort())
  })
  it('exposes only external HTTPS links with dated source and eligibility, no embedded credentials', () => {
    for (const provider of FAUCET_PROVIDERS) {
      expect(provider.mode).toBe('external')
      expect(provider.eligibility.length).toBeGreaterThan(20)
      expect(provider.verifiedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      for (const link of [provider.url, provider.source]) {
        const url = new URL(link)
        expect(url.protocol).toBe('https:')
        expect(url.username + url.password + url.search).toBe('')
      }
    }
  })
  it('keeps shared GenLayer balance in one faucet entry and unknown limits explicit', () => {
    expect(FAUCET_PROVIDERS.filter(provider => provider.blockchainId === 'genlayer-testnet')).toHaveLength(1)
    expect(FAUCET_PROVIDERS.find(provider => provider.id === 'studionet-studio')?.claimAmount).toBeNull()
    expect(FAUCET_PROVIDERS.find(provider => provider.id === 'solana-foundation')?.eligibility).toContain('prohibits AI agents')
  })
})
