import { afterEach, describe, expect, it, vi } from 'vitest'
import { readBlockchainNetwork } from '@/lib/genlayer/blockchain-read'
import { BLOCKCHAINS } from '@/lib/genlayer/networks'

const address = '0x1111111111111111111111111111111111111111'
const id = 'genlayer-mainnet'
const network = BLOCKCHAINS[id]
const checkpoint = network.settlementCheckpoint

function mockEndpoint(override: Record<string, unknown> | null = {}, height = '0xb760') {
  const methods: string[] = []
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe(network.rpcUrl)
    const { method, params } = JSON.parse(String(init.body))
    methods.push(method)
    let result
    if (method === 'eth_chainId') result = `0x${network.chainId.toString(16)}`
    else if (method === 'eth_blockNumber') result = height
    else if (method === 'eth_getBalance') result = '0xde0b6b3a7640000'
    else if (method === 'eth_getBlockByNumber' && params[0] === '0x0') result = { hash: network.genesisHash }
    else if (method === 'eth_getBlockByNumber' && params[0] === checkpoint.height)
      result = override === null ? null : { number: checkpoint.height, hash: checkpoint.hash, sendRoot: checkpoint.sendRoot, ...override }
    else if (method === 'eth_getBlockByNumber' && params[0] === height)
      result = { number: height, hash: `0x${'1'.repeat(64)}`, timestamp: `0x${Math.floor(Date.now() / 1000).toString(16)}` }
    else throw new Error('Unexpected RPC request.')
    return Response.json({ jsonrpc: '2.0', id: 1, result })
  })
  vi.stubGlobal('fetch', fetcher)
  return methods
}

describe('Mainnet L1 settlement checkpoint', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('requires the exact checkpoint and keeps the latest balance as a read observation', async () => {
    const methods = mockEndpoint()
    expect(await readBlockchainNetwork(id, address)).toMatchObject({
      balanceBaseUnits: '1000000000000000000',
      independentlyVerified: false,
      executionEnabled: false,
    })
    expect(methods).toContain('eth_getBalance')
  })

  it.each([
    [{ hash: `0x${'2'.repeat(64)}` }, '0xb760'],
    [{ sendRoot: `0x${'2'.repeat(64)}` }, '0xb760'],
    [{ number: '0xb758' }, '0xb760'],
    [null, '0xb760'],
    [{}, '0xb758'],
  ] as const)('rejects missing or inconsistent checkpoint evidence before an account read', async (data, height) => {
    const methods = mockEndpoint(data, height)
    await expect(readBlockchainNetwork(id, address)).rejects.toThrow('checkpoint')
    expect(methods).not.toContain('eth_getBalance')
  })
})
