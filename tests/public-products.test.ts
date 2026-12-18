import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PUBLIC_PRODUCTS, isPublicProductPath } from '@/lib/product-pages'
import { NAV_ITEMS } from '@/components/layout/navItems'
import { assertExecutionNetwork, getPublicLegacyNetworks, getPublicNetworkCatalog } from '@/lib/genlayer/networks'

describe('isolated public products', () => {
  it('publishes implemented products without adding application navigation', () => {
    for (const product of PUBLIC_PRODUCTS) {
      expect(isPublicProductPath(product.path)).toBe(true)
      expect(NAV_ITEMS.some(item => String(item.href) === product.path)).toBe(false)
      expect(readFileSync(`app${product.path}/page.tsx`, 'utf8')).toContain('ProductFrame')
    }
    expect(isPublicProductPath('/networks/unknown')).toBe(false)
  })
  it('keeps public network interaction free of wallet and signing dependencies', () => {
    const source = readFileSync('components/networks/NetworksDirectory.tsx', 'utf8')
    expect(source).not.toMatch(/from ['"](?:wagmi|@reown|.*useWallet|.*useDeployStore)/)
    expect(source).toContain('/api/networks/read?')
    expect(source).toContain('AbortController')
  })

  it('projects only fixed Mainnet wallet metadata without enabling execution', () => {
    const { blockchains } = getPublicNetworkCatalog()
    expect(blockchains.find(chain => chain.id === 'genlayer-testnet')?.walletMetadata).toBeNull()
    const mainnet = blockchains.find(chain => chain.id === 'genlayer-mainnet')
    expect(mainnet?.walletMetadata).toEqual({
      chainId: '0x28757b2',
      chainName: 'GenLayer Chain mainnet',
      nativeCurrency: { name: 'GEN', symbol: 'GEN', decimals: 18 },
      rpcUrls: ['https://rpc.chain.genlayer.com'],
      blockExplorerUrls: ['https://scan.chain.genlayer.com'],
    })
    expect(mainnet?.executionEnabled).toBe(false)
    expect(() => assertExecutionNetwork(mainnet?.id)).toThrow()
  })

  it('separates historical Asimov from the shared Clarke and Bradbury blockchain', () => {
    const { blockchains, deployments } = getPublicNetworkCatalog()
    expect(deployments.filter(item => item.blockchainId === 'genlayer-testnet').map(item => item.id).sort())
      .toEqual(['testnet-bradbury', 'testnet-clarke'])
    expect(deployments.find(item => item.id === 'testnet-asimov')).toMatchObject({
      blockchainId: 'testnet-asimov', deploymentId: 'asimov:legacy', chainId: 4221, status: 'retired', executionEnabled: false,
    })
    expect(blockchains.map(item => item.id)).not.toContain('testnet-asimov')
    expect(getPublicLegacyNetworks().find(item => item.id === 'testnet-asimov')?.chainRpcUrl)
      .toBe('https://rpc-asimov.genlayer.com')
    expect(() => assertExecutionNetwork('testnet-asimov')).toThrow()
  })
})
