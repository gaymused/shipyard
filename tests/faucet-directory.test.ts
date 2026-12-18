import { describe, expect, it } from 'vitest'
import { FAUCET_PROVIDERS } from '@/lib/faucets/providers'
import { filterFaucets, groupFaucets } from '@/lib/faucets/directory'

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

const all = { network: 'all', asset: 'all', search: '' }

describe('faucet provider presentation', () => {
  it('combines the Coinbase portal listing without dropping either network record', () => {
    const visible = filterFaucets(FAUCET_PROVIDERS, all)
    const groups = groupFaucets(visible)
    const coinbase = groups.find(group => group[0].id === 'cdp-base-sepolia')
    expect(groups).toHaveLength(7)
    expect(groups.flat()).toEqual(visible)
    expect(coinbase?.map(item => item.blockchainId)).toEqual(['base-sepolia', 'ethereum-sepolia'])
  })

  it.each(['base-sepolia', 'ethereum-sepolia'])('preserves %s network filtering', network => {
    const groups = groupFaucets(filterFaucets(FAUCET_PROVIDERS, { ...all, network }))
    expect(groups).toHaveLength(1)
    expect(groups[0]).toHaveLength(1)
    expect(groups[0][0].blockchainId).toBe(network)
  })

  it('keeps differing offers separate and excludes disabled records', () => {
    const providers = FAUCET_PROVIDERS.filter(item => item.id.startsWith('cdp-'))
    expect(groupFaucets([providers[0], { ...providers[1], claimAmount: 'Different amount' }])).toHaveLength(2)
    expect(filterFaucets([{ ...providers[0], enabled: false }], all)).toEqual([])
    expect(groupFaucets(filterFaucets(FAUCET_PROVIDERS, { ...all, search: 'coinbase', asset: 'Test ETH' }))).toHaveLength(1)
  })
})
