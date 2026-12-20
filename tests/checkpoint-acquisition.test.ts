import { afterEach, expect, it, vi } from 'vitest'
import { encodeAbiParameters, encodeEventTopics, parseAbi, sha256, toHex, type Hex } from 'viem'
import { checkpointAcquisition } from '@/lib/faucets/checkpoint-acquisition'
import { BLOCKCHAINS } from '@/lib/genlayer/networks'
import headers from './fixtures/rollup-checkpoint-headers.json'
const guardian = vi.hoisted(() => ({ check: vi.fn() }))
vi.mock('@/lib/guardian/contract-proof', () => ({ verifyContractProof: guardian.check }))
const h = (s: string) => `0x${s.repeat(64)}` as Hex
const rollup = `0x${'1'.repeat(40)}`, admin = `0x${'2'.repeat(40)}`
const header = headers['genlayer-testnet'], at = Number(BigInt(header.timestamp)) * 1000 + 1000
const abi = parseAbi(['event AssertionConfirmed(bytes32 indexed assertionHash, bytes32 blockHash, bytes32 sendRoot)'])
const log = { address: rollup, logIndex: '0x0', blockNumber: '0x63', blockHash: h('b'), transactionHash: h('e'), removed: false,
  topics: encodeEventTopics({ abi, eventName: 'AssertionConfirmed', args: { assertionHash: h('a') } }),
  data: encodeAbiParameters([{ type: 'bytes32' }, { type: 'bytes32' }], [header.hash as Hex, header.sendRoot as Hex]) }
function setup(mutate: (authority: string, method: string, params: unknown[], result: unknown) => unknown = (_a, _m, _p, r) => r) {
  const calls: { authority: string; method: string; params: unknown[] }[] = []
  const peer = (authority: string, l2 = false) => ({ authority, request: async (method: string, params: unknown[]) => {
    calls.push({ authority, method, params })
    let result: unknown
    if (method === 'eth_chainId') result = l2 ? '0x107d' : '0xaa36a7'
    if (method === 'eth_getBlockByNumber') result = params[0] === '0x0'
      ? { hash: l2 ? BLOCKCHAINS['genlayer-testnet'].genesisHash : '0x25a5cc106eea7138acab33231d7160d69cb777ee0c2c553fcddf5138993e6dd9' }
      : l2 ? header : { number: params[0] === 'finalized' ? '0x64' : params[0], hash: params[0] === '0x50' ? h('d') : params[0] === '0x63' ? h('b') : h('c'), timestamp: toHex(Math.floor(at / 1000)), transactions: [h('e')] }
    if (method === 'eth_call') result = h('a')
    if (method === 'eth_getLogs') result = [log]
    if (method === 'eth_getTransactionReceipt') result = { status: '0x1', transactionHash: h('e'), blockHash: h('b'), blockNumber: '0x63', logs: [log] }
    if (method === 'eth_getBlockByHash') result = header
    return mutate(authority, method, params, structuredClone(result))
  } })
  const topology = (slot: Hex) => ({ kind: 'proxy', implementationSlot: slot, implementation: admin,
    implementationRuntimeHash: h('f'), authoritySlot: h('3'), authorityWord: `0x${'0'.repeat(24)}${admin.slice(2)}` })
  const contract = (target: string, slot: Hex) => ({ id: 'synthetic', version: '1', chain: { chainId: 11155111, genesisHash: '0x25a5cc106eea7138acab33231d7160d69cb777ee0c2c553fcddf5138993e6dd9' },
    target, runtimeHash: h('f'), pinnedBlock: { number: '0x50', hash: h('d') }, maxBlockAgeMs: 10000, reviewReference: 'synthetic-review', topology: topology(slot) })
  const policy = { version: 1, reviewReference: 'synthetic-review', reviewedAt: at - 1000, expiresAt: at + 10000,
    maximumL1AgeMs: 10000, maximumL2AgeMs: 10000, contracts: [contract(rollup, h('1')), contract(rollup, h('2')), contract(admin, h('1'))], authorityIds: ['one', 'two'] }
  const policyJson = JSON.stringify(policy)
  const config = { policyJson, expectedDigest: sha256(toHex(policyJson)), providers: [peer('one'), peer('two')], l2: peer('l2', true), enabled: async () => true, now: () => at }
  guardian.check.mockResolvedValue({ status: 'verified-observation' })
  const prior = { number: header.number, hash: header.hash, l1Number: '0x50', l1Hash: h('d') }
  return { config, prior, calls }
}
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })
it('returns only a read-only candidate after independent provider agreement and three Guardian checks', async () => {
  const x = setup(), result = await checkpointAcquisition(x.config)(x.prior)
  expect(result).toMatchObject({ status: 'observed-candidate', executionEnabled: false, nextReference: { number: header.number, hash: header.hash } })
  expect(guardian.check).toHaveBeenCalledTimes(3)
  expect(x.calls.every(c => !/send|sign|broadcast/i.test(c.method))).toBe(true)
  expect(x.calls.filter(c => c.method === 'eth_getLogs')[0].params).toMatchObject([{ fromBlock: '0x25', toBlock: '0x64' }])
})
it.each(['chain', 'genesis', 'finalized', 'assertion', 'receipt', 'log', 'removed', 'l2-chain', 'l2-genesis', 'header', 'ancestor'])(
  'rejects %s disagreement without executing', async kind => {
    const x = setup((authority, method, params, result) => {
      if (authority === 'two' && kind === 'chain' && method === 'eth_chainId') return '0x1'
      if (authority === 'two' && kind === 'genesis' && method === 'eth_getBlockByNumber' && params[0] === '0x0') return { hash: h('f') }
      if (authority === 'two' && kind === 'finalized' && method === 'eth_getBlockByNumber' && params[0] === '0x64') return { ...result as object, hash: h('f') }
      if (authority === 'two' && kind === 'assertion' && method === 'eth_call') return h('f')
      if (kind === 'receipt' && method === 'eth_getTransactionReceipt') return { ...result as object, status: '0x0' }
      if (kind === 'log' && method === 'eth_getLogs') return [{ ...log, address: admin }]
      if (kind === 'removed' && method === 'eth_getTransactionReceipt') return { ...result as object, logs: [{ ...log, removed: true }] }
      if (authority === 'l2' && kind === 'l2-chain' && method === 'eth_chainId') return '0x1'
      if (authority === 'l2' && kind === 'l2-genesis' && method === 'eth_getBlockByNumber' && params[0] === '0x0') return { hash: h('f') }
      if (kind === 'header' && method === 'eth_getBlockByHash') return { ...result as object, stateRoot: h('f') }
      if (kind === 'ancestor' && method === 'eth_getBlockByNumber' && params[0] === '0x50') return { ...result as object, hash: h('f') }
      return result
    })
    expect(await checkpointAcquisition(x.config)(x.prior)).toBeNull()
  })
it('rejects Guardian mismatch, unavailable transport, missing prior and emergency disable', async () => {
  let x = setup(); guardian.check.mockResolvedValue({ status: 'mismatch' })
  expect(await checkpointAcquisition(x.config)(x.prior)).toBeNull()
  x = setup(() => { throw Error('Provider unavailable') }); expect(await checkpointAcquisition(x.config)(x.prior)).toBeNull()
  x = setup(); x.config.enabled = async () => false; expect(await checkpointAcquisition(x.config)(x.prior)).toBeNull(); expect(x.calls).toHaveLength(0)
  x = setup(); expect(await checkpointAcquisition(x.config)({ ...x.prior, l1Hash: h('0') })).toBeNull()
})
it('rechecks emergency pause and snapshots provider/config identities', async () => {
  const x = setup(); let checks = 0
  x.config.enabled = async () => ++checks === 1
  expect(await checkpointAcquisition(x.config)(x.prior)).toBeNull()
  const y = setup(), read = checkpointAcquisition(y.config)
  y.config.expectedDigest = h('f'); y.config.providers[0].authority = 'changed'
  expect(await read(y.prior)).toMatchObject({ policyDigest: sha256(toHex(y.config.policyJson)) })
})
it('rejects stale completion and enforces a shared deadline including emergency callback', async () => {
  const x = setup(); let clock = 0; x.config.now = () => ++clock < 8 ? at : at + 20000
  expect(await checkpointAcquisition(x.config)(x.prior)).toBeNull()
  vi.useFakeTimers(); const y = setup(); y.config.enabled = () => new Promise<boolean>(() => {})
  const pending = checkpointAcquisition(y.config)(y.prior)
  await vi.advanceTimersByTimeAsync(30001); expect(await pending).toBeNull()
})
it('does not shrink a rate-limited query or retry authentication failures', async () => {
  for (const detail of [{ code: -32005, message: 'rate limit exceeded' }, { code: 35, message: 'block range too large', status: 429 }]) {
    const x = setup((_a, method, _p, result) => { if (method === 'eth_getLogs') throw detail; return result })
    expect(await checkpointAcquisition(x.config)(x.prior)).toBeNull()
    expect(x.calls.filter(c => c.method === 'eth_getLogs')).toHaveLength(1)
  }
})
it('narrows only an explicitly identified block range limit', async () => {
  let requests = 0
  const x = setup((_a, method, _p, result) => { if (method === 'eth_getLogs' && ++requests === 1) throw { code: 35, message: 'block range too large' }; return result })
  expect(await checkpointAcquisition(x.config)(x.prior)).not.toBeNull()
  expect(x.calls.filter(c => c.method === 'eth_getLogs').map(c => c.params)).toMatchObject([
    [{ fromBlock: '0x25', toBlock: '0x64' }], [{ fromBlock: '0x45', toBlock: '0x64' }],
  ])
})
it('denies expiry during the final asynchronous emergency check', async () => {
  const x = setup(); let time = at, checks = 0
  x.config.now = () => time
  x.config.enabled = async () => { if (++checks === 2) time = at + 10000; return true }
  expect(await checkpointAcquisition(x.config)(x.prior)).toBeNull()
})
it('detaches provider-owned response objects before later asynchronous callbacks can change them', async () => {
  let owned: Record<string, unknown> | undefined
  const x = setup((_authority, method, _params, result) => {
    if (method === 'eth_getBlockByHash') owned = result as Record<string, unknown>
    return result
  })
  let checks = 0
  x.config.enabled = async () => { if (++checks === 2 && owned) owned.stateRoot = h('f'); return true }
  const result = await checkpointAcquisition(x.config)(x.prior)
  expect(result).not.toBeNull()
  expect(result!.header.stateRoot).toBe(header.stateRoot)
  expect(owned!.stateRoot).toBe(h('f'))
})
it('rejects oversized provider data and excessively many discovery results', async () => {
  for (const excessive of [' '.repeat(1048577), Array(2).fill(log)]) {
    const x = setup((_a, method, _p, result) => method === 'eth_getLogs' ? excessive : result)
    expect(await checkpointAcquisition(x.config)(x.prior)).toBeNull()
  }
})
it('rejects rollback, expired policies, changed review digest and incomplete independent authorities', async () => {
  const x = setup()
  expect(await checkpointAcquisition(x.config)({ ...x.prior, number: toHex(BigInt(header.number) + 1n) })).toBeNull()
  expect(await checkpointAcquisition(x.config)({ ...x.prior, l1Number: '0x65' })).toBeNull()
  expect(() => checkpointAcquisition({ ...x.config, expectedDigest: h('f') })).toThrow()
  expect(() => checkpointAcquisition({ ...x.config, providers: [x.config.providers[0], x.config.providers[0]] })).toThrow()
  expect(await checkpointAcquisition({ ...x.config, now: () => at + 10000 })(x.prior)).toBeNull()
})
it('bounds empty discovery and denies an unavailable strict genesis without fallback', async () => {
  let x = setup((_a, method, _p, result) => method === 'eth_getLogs' ? [] : result)
  expect(await checkpointAcquisition(x.config)(x.prior)).toBeNull()
  expect(x.calls.filter(c => c.method === 'eth_getLogs').length).toBeLessThanOrEqual(8)
  x = setup((a, method, params, result) => {
    if (a === 'two' && method === 'eth_getBlockByNumber' && params[0] === '0x0') throw { status: 403, code: -32602, message: 'Archive access requires authorization' }
    return result
  })
  expect(await checkpointAcquisition(x.config)(x.prior)).toBeNull()
  expect(x.calls.filter(c => c.authority === 'two' && c.method === 'eth_getBlockByNumber' && c.params[0] === '0x0')).toHaveLength(1)
  expect(x.calls.some(c => c.method === 'eth_getLogs')).toBe(false)
})
it('bounds a hung upstream transport with the same shared acquisition deadline', async () => {
  vi.useFakeTimers()
  const x = setup(() => new Promise(() => {}))
  const pending = checkpointAcquisition(x.config)(x.prior)
  await vi.advanceTimersByTimeAsync(30001)
  expect(await pending).toBeNull()
})
it('aborts an outstanding sibling transport when another peer fails immediately', async () => {
  const x = setup(); let signalSeen: AbortSignal | undefined, aborted = 0, cleaned = false, calls = 0
  const providers = [{ authority: 'one', request: async (_method: string, _params: unknown[], signal: AbortSignal) => {
    signalSeen = signal; calls++
    try { return await new Promise((_resolve, reject) => signal.addEventListener('abort', () => { aborted++; reject(Error('Cancelled sibling')) }, { once: true })) }
    finally { cleaned = true }
  } }, { authority: 'two', request: async () => { throw Error('Unavailable peer') } }]
  expect(await checkpointAcquisition({ ...x.config, providers })(x.prior)).toBeNull()
  await Promise.resolve(); await Promise.resolve()
  expect(signalSeen?.aborted).toBe(true); expect(aborted).toBe(1); expect(cleaned).toBe(true); expect(calls).toBe(1)
})
