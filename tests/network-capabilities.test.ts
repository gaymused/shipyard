import { afterEach, describe, expect, it, vi } from 'vitest'
import { verifyNetwork } from '@/lib/genlayer/capabilities'
import { NETWORKS } from '@/lib/genlayer/networks'
import { encodeAbiParameters } from 'viem'

const originalClarke = { ...NETWORKS['testnet-clarke'] }
afterEach(() => {
  vi.unstubAllGlobals()
  Object.assign(NETWORKS['testnet-clarke'], originalClarke)
})
function responses(overrides: Record<string, unknown> = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, options: RequestInit) => {
      const body = JSON.parse(String(options.body)) as { method: string }
      const results: Record<string, unknown> = {
        eth_chainId: '0xf22f',
        eth_blockNumber: '0x100',
        sim_getFeeConfig: { enabled: true },
      }
      return Response.json({
        jsonrpc: '2.0',
        id: 1,
        result: Object.hasOwn(overrides, body.method)
          ? overrides[body.method]
          : results[body.method],
      })
    })
  )
}
describe('network readiness', () => {
  it('checks Studio identity and fee capability rather than block height alone', async () => {
    responses()
    expect(await verifyNetwork('studionet')).toMatchObject({ chainId: 61999, feesEnabled: true })
  })
  it('rejects the wrong chain and an unknown fee capability', async () => {
    responses({ eth_chainId: '0x107d' })
    await expect(verifyNetwork('studionet')).rejects.toThrow('chain identity')
    responses({ sim_getFeeConfig: null })
    await expect(verifyNetwork('studionet')).rejects.toThrow('fee capability')
  })
  it('does not fall back to a gasless or older Studio after an RPC error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: { code: -32601, message: 'Method not found' } }))
    )
    await expect(verifyNetwork('studionet')).rejects.toMatchObject({
      message: 'RPC request failed. Retry when the endpoint is available.',
      code: -32601,
    })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('blocks retired targets without contacting an RPC', async () => {
    responses()
    await expect(verifyNetwork('testnet-asimov')).rejects.toThrow('Historical access')
    expect(fetch).not.toHaveBeenCalled()
  })
  it('verifies public deployment identity and blocks a node that is still syncing', async () => {
    const network = NETWORKS['testnet-clarke']
    Object.assign(network, { rpcUrl: 'https://node.invalid', writeEnabled: true })
    let blocksBehind = 1
    let manager = network.addressManager!
    const snapshots: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, options: RequestInit) => {
        const { method, params } = JSON.parse(String(options.body))
        let result: unknown
        if (method === 'eth_chainId') result = '0x107d'
        else if (method === 'eth_blockNumber') result = '0x100'
        else if (method === 'eth_getBlockByNumber') result = { hash: network.genesisHash }
        else if (method === 'eth_getCode') result = '0x1234'
        else if (method === 'gen_syncing')
          result = { syncedBlock: '0x100', latestBlock: '0x100', blocksBehind }
        else if (method === 'eth_call') {
          const registryLookup =
            params[0].to.toLowerCase() === network.addressManager!.toLowerCase()
          if (registryLookup) snapshots.push(params[1])
          result = encodeAbiParameters(
            [{ type: 'address' }],
            [registryLookup ? `0x${'4'.repeat(40)}` : (manager as `0x${string}`)]
          )
        }
        return Response.json({ jsonrpc: '2.0', id: 1, result })
      })
    )
    await expect(verifyNetwork('testnet-clarke')).rejects.toThrow('still syncing')
    blocksBehind = 0
    expect(await verifyNetwork('testnet-clarke')).toMatchObject({
      chainId: 4221,
      deploymentId: network.deploymentId,
    })
    expect(snapshots.every((snapshot) => snapshot === '0x100')).toBe(true)
    manager = `0x${'5'.repeat(40)}`
    await expect(verifyNetwork('testnet-clarke')).rejects.toThrow('different consensus deployment')
  })
})
