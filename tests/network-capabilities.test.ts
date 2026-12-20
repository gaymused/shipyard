import { afterEach, describe, expect, it, vi } from 'vitest'
import { verifyNetwork } from '@/lib/genlayer/capabilities'
import { NETWORKS, TEST_DEPLOYMENT_NODE_URLS } from '@/lib/genlayer/networks'
import { createReadClient, readContractMethod } from '@/lib/genlayer/client'
import { abi } from 'genlayer-js'
import { encodeAbiParameters, toHex } from 'viem'

const originalClarke = { ...NETWORKS['testnet-clarke'] }
const originalBradbury = { ...NETWORKS['testnet-bradbury'] }
afterEach(() => {
  vi.unstubAllGlobals()
  Object.assign(NETWORKS['testnet-clarke'], originalClarke)
  Object.assign(NETWORKS['testnet-bradbury'], originalBradbury)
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
      vi.fn(async () => Response.json({ jsonrpc: '2.0', id: 1, error: { code: -32601, message: 'Method not found' } }))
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
  it.each(['testnet-clarke', 'testnet-bradbury'] as const)('binds %s to its own node, genesis and manager', async (id) => {
    const network = NETWORKS[id]
    const other = id === 'testnet-clarke' ? 'testnet-bradbury' : 'testnet-clarke'
    network.rpcUrl = TEST_DEPLOYMENT_NODE_URLS[id]
    let blocksBehind = 1
    let manager = network.addressManager!
    let genesis = network.genesisHash
    let settlementBlockHash = `0x${'3'.repeat(64)}`
    let settlementRegistryAddress = `0x${'4'.repeat(40)}`
    let reorgNodeAfterFirstRead = false
    let nodeBlockReads = 0
    const address = `0x${'7'.repeat(40)}`
    const snapshots: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, options: RequestInit) => {
        expect([TEST_DEPLOYMENT_NODE_URLS[id], network.chainRpcUrl]).toContain(url)
        const isSettlement = url === network.chainRpcUrl
        const { method, params } = JSON.parse(String(options.body))
        if (isSettlement) expect(method.startsWith('eth_')).toBe(true)
        let result: unknown
        if (method === 'eth_chainId') result = '0x107d'
        else if (method === 'eth_blockNumber') result = '0x100'
        else if (method === 'eth_getBlockByNumber') result = params[0] === '0x0'
          ? { hash: isSettlement ? network.genesisHash : genesis }
          : { number: '0x100', hash: isSettlement ? settlementBlockHash :
            `0x${(reorgNodeAfterFirstRead && ++nodeBlockReads > 1 ? '9' : '3').repeat(64)}` }
        else if (method === 'eth_getCode') result = '0x1234'
        else if (method === 'gen_getContractCode') {
          expect(params[0].address).toBe(address)
          result = 'cHJvYmU='
        } else if (method === 'gen_getContractSchema') {
          expect(params).toEqual([{ code: 'cHJvYmU=' }])
          result = { methods: { get_value: { params: [], kwparams: {}, readonly: true } } }
        } else if (method === 'gen_call') {
          expect(params[0]).toMatchObject({ type: 'read', to: address })
          result = toHex(abi.calldata.encode(id))
        }
        else if (method === 'gen_syncing')
          result = { syncedBlock: '0x100', latestBlock: '0x100', blocksBehind }
        else if (method === 'eth_call') {
          const registryLookup =
            params[0].to.toLowerCase() === network.addressManager!.toLowerCase()
          snapshots.push(params[1])
          result = encodeAbiParameters(
            [{ type: 'address' }],
            [registryLookup ? ((isSettlement ? settlementRegistryAddress : `0x${'4'.repeat(40)}`) as `0x${string}`) : (manager as `0x${string}`)]
          )
        }
        return Response.json({ jsonrpc: '2.0', id: 1, result })
      })
    )
    await expect(verifyNetwork(id)).rejects.toThrow('still syncing')
    blocksBehind = 0
    expect(await verifyNetwork(id)).toMatchObject({
      chainId: 4221,
      deploymentId: network.deploymentId,
    })
    expect(snapshots.every((snapshot) => snapshot === '0x100')).toBe(true)
    await expect(readContractMethod(id, address, 'get_value')).resolves.toBe(id)
    settlementBlockHash = `0x${'8'.repeat(64)}`
    await expect(createReadClient(id)).rejects.toThrow('settlement chain snapshot')
    settlementBlockHash = `0x${'3'.repeat(64)}`
    settlementRegistryAddress = `0x${'8'.repeat(40)}`
    await expect(createReadClient(id)).rejects.toThrow('settlement chain')
    settlementRegistryAddress = `0x${'4'.repeat(40)}`
    reorgNodeAfterFirstRead = true
    await expect(createReadClient(id)).rejects.toThrow('snapshot changed')
    reorgNodeAfterFirstRead = false
    manager = NETWORKS[other].addressManager!
    await expect(createReadClient(id)).rejects.toThrow('different consensus deployment')
    genesis = `0x${'0'.repeat(64)}`
    await expect(createReadClient(id)).rejects.toThrow('genesis')
    vi.mocked(fetch).mockClear()
    for (const url of ['', network.chainRpcUrl, TEST_DEPLOYMENT_NODE_URLS[other]]) {
      network.rpcUrl = url
      await expect(createReadClient(id)).rejects.toThrow(/configured|qualification/)
    }
    expect(fetch).not.toHaveBeenCalled()
  })
})
