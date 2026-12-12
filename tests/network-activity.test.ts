import { describe, expect, it } from 'vitest'
import { ACTIVITY_BLOCKS, ACTIVITY_CHAIN, readNetworkActivity } from '@/lib/genlayer/network-activity'
import type { rpcRequest } from '@/lib/genlayer/rpc'

const hash = (value: number) => `0x${value.toString(16).padStart(64, '0')}`
const time = Math.floor(Date.now() / 1000) - 120
function fixture(change?: (value: Record<string, unknown>, height: number) => unknown): typeof rpcRequest {
  return async (_url, method, params = []) => {
    if (method === 'eth_chainId') return '0x107d'
    if (params[0] === '0x0') return { hash: ACTIVITY_CHAIN.genesis }
    const height = params[0] === 'latest' ? 30 : Number(BigInt(String(params[0])))
    const value = { number: `0x${height.toString(16)}`, hash: hash(height), parentHash: hash(height - 1), timestamp: `0x${(time + height).toString(16)}`, transactions: Array.from({ length: height % 3 }, (_, index) => hash(height * 10 + index)) }
    return change ? change(value, height) : value
  }
}
describe('live chain activity', () => {
  it('returns a contiguous bounded window with real counts, including empty blocks', async () => {
    const result = await readNetworkActivity(fixture())
    expect(result.blocks).toHaveLength(ACTIVITY_BLOCKS)
    expect(result.blocks[0].number).toBe(7)
    expect(result.blocks.at(-1)?.transactions).toBe(0)
    expect(result.blocks.reduce((sum, item) => sum + item.transactions, 0)).toBe(24)
    expect(result.network).toBe('genlayer-testnet')
  })
  it('rejects the wrong chain even when blocks are returned', async () => {
    const rpc = fixture()
    await expect(readNetworkActivity(async (...args) => args[1] === 'eth_chainId' ? '0xf22f' : rpc(...args))).rejects.toThrow('identity')
  })
  it('rejects a different genesis on the correct chain ID', async () => {
    const rpc = fixture()
    await expect(readNetworkActivity(async (...args) => args[2]?.[0] === '0x0' ? { hash: hash(1) } : rpc(...args))).rejects.toThrow('identity')
  })
  it('does not graph placeholder blocks as zero activity', async () => {
    await expect(readNetworkActivity(fixture(value => ({ ...value, hash: hash(0) })))).rejects.toThrow('identity')
  })
  it('rejects missing blocks instead of filling a zero', async () => {
    await expect(readNetworkActivity(fixture((value, height) => height === 12 ? null : value))).rejects.toThrow()
  })
  it('rejects a reorganization or inconsistent parent chain during retrieval', async () => {
    await expect(readNetworkActivity(fixture((value, height) => height === 12 ? { ...value, parentHash: hash(99) } : value))).rejects.toThrow('window changed')
  })
  it('rejects malformed transactions and incorrect block heights', async () => {
    await expect(readNetworkActivity(fixture(value => ({ ...value, transactions: [{}] })))).rejects.toThrow('transactions')
    await expect(readNetworkActivity(fixture((value, height) => height === 12 ? { ...value, number: '0xff' } : value))).rejects.toThrow('different block')
  })
})
