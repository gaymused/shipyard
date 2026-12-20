import { expect, it, vi } from 'vitest'
import { publicCanonicalClaimReader } from '@/lib/faucets/public-canonical-reader'
import { BLOCKCHAINS } from '@/lib/genlayer/networks'
import type { FaucetSigningRecord } from '@/lib/faucets/restricted-signer'
const h = (n: string) => `0x${n.repeat(64)}`
const sender = `0x${'1'.repeat(40)}`, recipient = `0x${'2'.repeat(40)}`, original = h('a')
const record = { hash: original, intent: { chainId: 4221, genesisHash: BLOCKCHAINS['genlayer-testnet'].genesisHash, sender, recipient } } as FaucetSigningRecord
function provider(authority: string, mutate: (method: string, params: unknown[], result: unknown) => unknown = (_m, _p, r) => r) {
  return { authority, request: async (method: string, params: unknown[]) => {
    let result: unknown
    if (method === 'eth_chainId') result = '0x107d'
    if (method === 'eth_getTransactionByHash') result = { hash: original, from: sender, to: recipient, nonce: '0x0', value: '0x1', input: '0x', chainId: '0x107d', type: '0x2', gas: '0x5208', maxFeePerGas: '0x1', blockHash: h('c'), blockNumber: '0xb' }
    if (method === 'eth_getTransactionReceipt') result = { transactionHash: original, from: sender, to: recipient, blockHash: h('c'), blockNumber: '0xb', status: '0x1', gasUsed: '0x5208', effectiveGasPrice: '0x1', contractAddress: null, logs: [] }
    if (method === 'eth_getBlockByNumber') result = params[0] === '0x0' ? { hash: BLOCKCHAINS['genlayer-testnet'].genesisHash } : params[0] === '0xa' ? { number: '0xa', hash: h('b') } : params[0] === '0xb' ? { number: '0xb', hash: h('c'), parentHash: h('b'), timestamp: '0x3e8', transactions: [original] } : { number: '0xc', hash: h('d'), timestamp: '0x3e9' }
    if (method === 'eth_getBalance') result = '0x10000'
    if (method === 'eth_getTransactionCount') result = params[1] === '0xa' ? '0x0' : '0x1'
    return mutate(method, params, result)
  } }
}
const run = (second = provider('two')) => publicCanonicalClaimReader([provider('one'), second], { now: () => 1002000, maximumFinalizedAgeMs: 10000 })({ requestId: 'synthetic-request', record })
it('acquires exact canonical block-bound evidence from independent qualified peers', async () => {
  expect(await run()).toMatchObject({ finalizedAt: 1000000, observation: { chainId: 4221, finalizedHeight: 12n, canonicalBlockHash: h('c') } })
})
it('rejects duplicate operator identities', () => {
  expect(() => publicCanonicalClaimReader([provider('one'), provider('one')], { maximumFinalizedAgeMs: 10000 })).toThrow()
})
it.each(['identity', 'genesis', 'transaction', 'receipt', 'finality', 'stale', 'balance', 'oversize', 'reorg'])('fails closed on %s disagreement', async reason => {
  let checks = 0
  const p = provider('two', (method, params, result) => {
    if (reason === 'identity' && method === 'eth_chainId') return '0x1'
    if (reason === 'genesis' && method === 'eth_getBlockByNumber' && params[0] === '0x0') return { hash: h('e') }
    if (reason === 'transaction' && method === 'eth_getTransactionByHash') return { ...result as object, hash: h('e') }
    if (reason === 'receipt' && method === 'eth_getTransactionReceipt') return { ...result as object, blockHash: h('e') }
    if (reason === 'finality' && method === 'eth_getBlockByNumber' && params[0] === 'finalized') return { ...result as object, number: '0xa' }
    if (reason === 'stale' && method === 'eth_getBlockByNumber' && params[0] === 'finalized') return { ...result as object, timestamp: '0x1' }
    if (reason === 'balance' && method === 'eth_getBalance') return '0x10001'
    if (reason === 'oversize' && method === 'eth_chainId') return 'a'.repeat(1048577)
    if (reason === 'reorg' && method === 'eth_getBlockByNumber' && params[0] === '0xb' && ++checks > 1) return { ...result as object, hash: h('e') }
    return result
  })
  expect(await run(p)).toBeNull()
})
it('returns null for provider failures and mainnet intents', async () => {
  expect(await run({ authority: 'two', request: async () => { throw Error() } })).toBeNull()
  expect(await publicCanonicalClaimReader([provider('one'), provider('two')], { maximumFinalizedAgeMs: 10000 })({ requestId: 'test', record: { ...record, intent: { ...record.intent, chainId: 42424242 } } })).toBeNull()
})
it('aborts a pending sibling transport after immediate provider failure', async () => {
  let signalSeen: AbortSignal | undefined, aborted = 0, cleaned = false
  const waiting = { authority: 'one', request: async (_method: string, _params: unknown[], signal: AbortSignal) => {
    signalSeen = signal
    try { return await new Promise((_resolve, reject) => signal.addEventListener('abort', () => { aborted++; reject(Error('Cancelled sibling')) }, { once: true })) }
    finally { cleaned = true }
  } }
  const failed = { authority: 'two', request: async () => { throw Error('Unavailable peer') } }
  expect(await publicCanonicalClaimReader([waiting, failed], { now: () => 1002000, maximumFinalizedAgeMs: 10000 })({ requestId: 'synthetic-request', record })).toBeNull()
  await Promise.resolve(); await Promise.resolve()
  expect(signalSeen?.aborted).toBe(true); expect(aborted).toBe(5); expect(cleaned).toBe(true)
})

it('rejects divergent finalized hashes at the same height even when payout agrees', async () => {
  expect(await run(provider('two', (method, params, result) => method === 'eth_getBlockByNumber' && ['finalized', '0xc'].includes(String(params[0])) ? { ...result as object, hash: h('e') } : result))).toBeNull()
})
it('accepts differing finalized heights only with matching lower checkpoint on higher peer', async () => {
  const high = (divergent: boolean) => provider('two', (method, params, result) => {
    if (method === 'eth_getBlockByNumber' && ['finalized', '0xd'].includes(String(params[0]))) return { number: '0xd', hash: h('e'), timestamp: '0x3e9' }
    if (divergent && method === 'eth_getBlockByNumber' && params[0] === '0xc') return { number: '0xc', hash: h('f'), timestamp: '0x3e9' }
    return result
  })
  expect(await run(high(false))).toMatchObject({ observation: { finalizedHeight: 12n } })
  expect(await run(high(true))).toBeNull()
})

it('rechecks freshness at completion and rejects backwards clock movement', async () => {
  for (const completed of [1015000, 1001000]) {
    let calls = 0
    const read = publicCanonicalClaimReader([provider('one'), provider('two')], { now: () => ++calls === 1 ? 1002000 : completed, maximumFinalizedAgeMs: 10000 })
    expect(await read({ requestId: 'synthetic-request', record })).toBeNull()
  }
})
it('uses one total deadline including ancestry verification', async () => {
  vi.useFakeTimers()
  try {
    const originalPeer = provider('two')
    const high = { authority: 'two', request: async (method: string, params: unknown[]) => {
      if (method === 'eth_getBlockByNumber' && params[0] === 'finalized') {
        await new Promise(resolve => setTimeout(resolve, 14000))
        return { number: '0xd', hash: h('e'), timestamp: '0x3e9' }
      }
      if (method === 'eth_getBlockByNumber' && params[0] === '0xd') return { number: '0xd', hash: h('e'), timestamp: '0x3e9' }
      if (method === 'eth_getBlockByNumber' && params[0] === '0xc') {
        await new Promise(resolve => setTimeout(resolve, 2000))
      }
      return originalPeer.request(method, params)
    } }
    const pending = run(high)
    await vi.advanceTimersByTimeAsync(15001)
    expect(await pending).toBeNull()
  } finally { vi.useRealTimers() }
})
