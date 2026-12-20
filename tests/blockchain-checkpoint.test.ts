import { afterEach, describe, expect, it, vi } from 'vitest'
import { readBlockchainNetwork } from '@/lib/genlayer/blockchain-read'
import { BLOCKCHAINS, type BlockchainId } from '@/lib/genlayer/networks'
import headers from './fixtures/rollup-checkpoint-headers.json'
import historicalHeaders from './fixtures/rollup-checkpoint-headers-before-testnet-11c21d.json'
import { hashExecutionHeader } from '@/lib/genlayer/rollup-header'

const address = '0x1111111111111111111111111111111111111111'

it('preserves the older authenticated testnet header as historical, not the active pin', () => {
  const old = historicalHeaders['genlayer-testnet']
  expect(hashExecutionHeader(old)).toBe(old.hash)
  expect(BigInt(BLOCKCHAINS['genlayer-testnet'].settlementCheckpoint.height)).toBeGreaterThan(BigInt(old.number))
  expect(BLOCKCHAINS['genlayer-testnet'].settlementCheckpoint.hash).not.toBe(old.hash)
  expect(headers['genlayer-mainnet']).toEqual(historicalHeaders['genlayer-mainnet'])
})

function mockEndpoint(id: BlockchainId, override: Record<string, unknown> | null, delta: 1n | -1n) {
  const network = BLOCKCHAINS[id]
  const checkpoint = network.settlementCheckpoint
  if (!checkpoint) throw new Error('Expected a pinned settlement checkpoint.')
  const height = `0x${(BigInt(checkpoint.height) + delta).toString(16)}`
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
      result = override === null ? null : { ...headers[id], ...override }
    else if (method === 'eth_getBlockByNumber' && params[0] === height)
      result = { number: height, hash: `0x${'1'.repeat(64)}`, timestamp: `0x${Math.floor(Date.now() / 1000).toString(16)}` }
    else throw new Error('Unexpected RPC request.')
    return Response.json({ jsonrpc: '2.0', id: 1, result })
  })
  vi.stubGlobal('fetch', fetcher)
  return methods
}

describe.each(['genlayer-mainnet', 'genlayer-testnet'] as const)('%s L1 settlement checkpoint', id => {
  afterEach(() => vi.unstubAllGlobals())

  it('requires the exact checkpoint and keeps the latest balance as a read observation', async () => {
    const methods = mockEndpoint(id, {}, 1n)
    expect(await readBlockchainNetwork(id, address)).toMatchObject({
      balanceBaseUnits: '1000000000000000000',
      independentlyVerified: false,
      executionEnabled: false,
    })
    expect(methods).toContain('eth_getBalance')
  })

  it.each([
    [{ hash: `0x${'2'.repeat(64)}` }, 1n],
    [{ sendRoot: `0x${'2'.repeat(64)}` }, 1n],
    [{ number: '0x0' }, 1n],
    [{ stateRoot: `0x${'3'.repeat(64)}` }, 1n],
    [{ extraData: `0x${'4'.repeat(64)}` }, 1n],
    [{ logsBloom: '0x' }, 1n],
    [{ requestsHash: `0x${'5'.repeat(64)}` }, 1n],
    [null, 1n],
    [{}, -1n],
  ] as const)('rejects missing or inconsistent checkpoint evidence before an account read', async (data, delta) => {
    const methods = mockEndpoint(id, data, delta)
    await expect(readBlockchainNetwork(id, address)).rejects.toThrow('checkpoint')
    expect(methods).not.toContain('eth_getBalance')
  })
})
