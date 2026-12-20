import { describe, expect, it } from 'vitest'
import { contractReadBlocker, DEFAULT_NETWORK, getContractReadNetworks, getSelectableNetworks, getRegistryNetworks, isNetworkId, NETWORKS, TEST_DEPLOYMENT_NODE_URLS, TOTAL_NETWORK_COUNT } from '@/lib/genlayer/networks'
import { prepareWallet } from '@/lib/genlayer/transactions'
import { vi } from 'vitest'

describe('environment registry', () => {
  it('blocks wallet access for chain-only Mainnet and unqualified testnet deployments', async () => {
    const request = vi.fn()
    for (const id of ['genlayer-mainnet', 'testnet-clarke', 'testnet-bradbury', 'testnet-asimov']) {
      await expect(prepareWallet({ request }, id as never, '0x' + '1'.repeat(40)))
        .rejects.toThrow('Transaction execution is unavailable')
    }
    expect(request).not.toHaveBeenCalled()
  })
  it('retains historical Asimov without offering new deployments', () => {
    expect(NETWORKS['testnet-asimov'].status).toBe('retired')
    expect(getSelectableNetworks().some(network => network.id === 'testnet-asimov')).toBe(false)
    expect(getRegistryNetworks().some(network => network.id === 'testnet-asimov')).toBe(true)
  })
  it('keeps separate deployment identities for shared wallet chains', () => {
    expect(NETWORKS['testnet-clarke'].chainId).toBe(NETWORKS['testnet-bradbury'].chainId)
    expect(NETWORKS['testnet-clarke'].deploymentId).not.toBe(NETWORKS['testnet-bradbury'].deploymentId)
    expect(NETWORKS['testnet-clarke'].addressManager).not.toBe(NETWORKS['testnet-bradbury'].addressManager)
  })
  it('distinguishes missing node configuration from deployment-specific read qualification', () => {
    expect(getContractReadNetworks().map(network => network.id)).toEqual(['studionet', 'studio-dev', 'localnet'])
    for (const id of ['testnet-clarke', 'testnet-bradbury'] as const) {
      const network = NETWORKS[id]
      expect(contractReadBlocker({ ...network, rpcUrl: network.chainRpcUrl })).toContain('deployment-specific Intelligent Contract endpoint')
      const configured = { ...network, rpcUrl: TEST_DEPLOYMENT_NODE_URLS[id] }
      expect(contractReadBlocker(configured)).toContain('pending runtime qualification')
      expect(contractReadBlocker({ ...configured, appContractReadsEnabled: true })).toBeNull()
      expect(configured.writeEnabled).toBe(false)
    }
  })
  it('uses explicit preview identity and excludes unconfigured targets from supported counts', () => {
    expect(DEFAULT_NETWORK).toBe('studionet')
    expect(NETWORKS['studio-dev'].chainId).toBe(61997)
    expect(NETWORKS.studionet.chainId).toBe(61999)
    expect(TOTAL_NETWORK_COUNT).toBe(getSelectableNetworks().length)
    expect(getSelectableNetworks().every(network => Boolean(network.rpcUrl))).toBe(true)
  })
  it('rejects inherited property names as network identifiers', () => {
    expect(isNetworkId('__proto__')).toBe(false)
    expect(isNetworkId('constructor')).toBe(false)
    expect(isNetworkId('studionet')).toBe(true)
  })
})
