import { record, rpcRequest } from './rpc'
import { BLOCKCHAINS } from './networks'

// This is the shared settlement chain, not a Clarke or Bradbury contract node.
export const ACTIVITY_CHAIN = {
  id: 'genlayer-testnet',
  chainId: BLOCKCHAINS['genlayer-testnet'].chainId,
  name: 'GenLayer testnet L2',
  rpc: BLOCKCHAINS['genlayer-testnet'].rpcUrl,
  explorer: BLOCKCHAINS['genlayer-testnet'].explorerUrl,
  genesis: BLOCKCHAINS['genlayer-testnet'].genesisHash,
} as const
export const ACTIVITY_BLOCKS = 24
export type ActivityBlock = { number: number; hash: string; parentHash: string; timestamp: number; transactions: number }
export type NetworkActivity = {
  network: typeof ACTIVITY_CHAIN.id
  chainId: number
  checkedAt: string
  blocks: ActivityBlock[]
}

function quantity(value: unknown): number {
  if (typeof value !== 'string' || !/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(value)) throw new Error('Invalid RPC quantity.')
  const number = Number(BigInt(value))
  if (!Number.isSafeInteger(number) || number < 0) throw new Error('RPC quantity exceeds the supported range.')
  return number
}
function block(value: unknown): ActivityBlock {
  const item = record(value)
  const hash = /^0x[0-9a-f]{64}$/i
  if (typeof item.hash !== 'string' || !hash.test(item.hash) || /^0x0+$/i.test(item.hash) || typeof item.parentHash !== 'string' || !hash.test(item.parentHash)) throw new Error('Unverifiable block identity.')
  if (!Array.isArray(item.transactions) || item.transactions.length > 10000 || !item.transactions.every(tx => typeof tx === 'string' && hash.test(tx)) || new Set(item.transactions).size !== item.transactions.length) throw new Error('Invalid block transactions.')
  const timestamp = quantity(item.timestamp)
  if (timestamp === 0 || timestamp > Math.floor(Date.now() / 1000) + 120) throw new Error('Invalid block time.')
  return { number: quantity(item.number), hash: item.hash, parentHash: item.parentHash, timestamp, transactions: item.transactions.length }
}

/** A complete, contiguous window. A missing block is an error, never zero activity. */
export async function readNetworkActivity(
  rpc: typeof rpcRequest = rpcRequest,
  signal?: AbortSignal,
): Promise<NetworkActivity> {
  const abort = signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000)
  const call = (method: string, params: unknown[]) => rpc(ACTIVITY_CHAIN.rpc, method, params, abort)
  const [chain, genesis, latest] = await Promise.all([
    call('eth_chainId', []), call('eth_getBlockByNumber', ['0x0', false]), call('eth_getBlockByNumber', ['latest', false]),
  ])
  if (quantity(chain) !== ACTIVITY_CHAIN.chainId || record(genesis).hash !== ACTIVITY_CHAIN.genesis) throw new Error('Network identity does not match the configured chain.')
  const head = block(latest)
  const start = Math.max(1, head.number - ACTIVITY_BLOCKS + 1)
  const blocks: ActivityBlock[] = []
  for (let number = start; number < head.number; number += 4) {
    const heights = Array.from({ length: Math.min(4, head.number - number) }, (_, index) => number + index)
    blocks.push(...await Promise.all(heights.map(async height => {
      const value = block(await call('eth_getBlockByNumber', [`0x${height.toString(16)}`, false]))
      if (value.number !== height) throw new Error('RPC returned a different block.')
      return value
    })))
  }
  blocks.push(head)
  for (let index = 1; index < blocks.length; index++) {
    const current = blocks[index], previous = blocks[index - 1]
    if (current.number !== previous.number + 1 || current.parentHash.toLowerCase() !== previous.hash.toLowerCase() || current.timestamp < previous.timestamp) throw new Error('The block window changed during retrieval. Retry.')
  }
  return { network: ACTIVITY_CHAIN.id, chainId: ACTIVITY_CHAIN.chainId, checkedAt: new Date().toISOString(), blocks }
}
