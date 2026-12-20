import { expect, it } from 'vitest'
import { encodeAbiParameters, encodeEventTopics, keccak256, parseAbi, sha256, toHex, type Hex } from 'viem'
import { checkpointAcquisition } from '@/lib/faucets/checkpoint-acquisition'
import { BLOCKCHAINS } from '@/lib/genlayer/networks'
import headers from './fixtures/rollup-checkpoint-headers.json'

const h = (s: string) => `0x${s.repeat(64)}` as Hex
const rollup = `0x${'1'.repeat(40)}`, admin = `0x${'2'.repeat(40)}`, implementation = `0x${'3'.repeat(40)}`
const code = '0x60006000', runtime = keccak256(code)
const header = headers['genlayer-testnet'], at = Number(BigInt(header.timestamp)) * 1000 + 1000
const genesis = '0x25a5cc106eea7138acab33231d7160d69cb777ee0c2c553fcddf5138993e6dd9'
const word = (address: string) => `0x${'0'.repeat(24)}${address.slice(2)}`
const abi = parseAbi(['event AssertionConfirmed(bytes32 indexed assertionHash, bytes32 blockHash, bytes32 sendRoot)'])
function fixture(drift?: 'runtime' | 'authority') {
  const calls: { method: string; params: unknown[] }[] = []
  const log = { address: rollup, logIndex: '0x0', blockNumber: '0x63', blockHash: h('b'), transactionHash: h('e'), removed: false,
    topics: encodeEventTopics({ abi, eventName: 'AssertionConfirmed', args: { assertionHash: h('a') } }),
    data: encodeAbiParameters([{ type: 'bytes32' }, { type: 'bytes32' }], [header.hash as Hex, header.sendRoot as Hex]) }
  const peer = (authority: string, l2 = false) => ({ authority, request: async (method: string, params: unknown[]) => {
    calls.push({ method, params })
    if (method === 'eth_chainId') return l2 ? '0x107d' : '0xaa36a7'
    if (method === 'eth_getBlockByNumber') {
      if (params[0] === '0x0') return { hash: l2 ? BLOCKCHAINS['genlayer-testnet'].genesisHash : genesis, timestamp: '0x0' }
      if (l2) return header
      return { number: params[0] === 'finalized' ? '0x64' : params[0], hash: params[0] === '0x50' ? h('d') : params[0] === '0x63' ? h('b') : h('c'),
        timestamp: toHex(Math.floor(at / 1000)), transactions: [h('e')] }
    }
    if (method === 'eth_getCode') return drift === 'runtime' && authority === 'two' ? '0x6001' : code
    if (method === 'eth_getStorageAt') return params[1] === h('4') ? word(drift === 'authority' && authority === 'two' ? implementation : admin) : word(implementation)
    if (method === 'eth_call') return h('a')
    if (method === 'eth_getLogs') return [log]
    if (method === 'eth_getTransactionReceipt') return { status: '0x1', transactionHash: h('e'), blockHash: h('b'), blockNumber: '0x63', logs: [log] }
    if (method === 'eth_getBlockByHash') return header
    throw Error('Unexpected acquisition method')
  } })
  const contract = (target: string, slot: Hex) => ({ id: 'synthetic-contract', version: '1', chain: { chainId: 11155111, genesisHash: genesis },
    target, runtimeHash: runtime, pinnedBlock: { number: '0x50', hash: h('d') }, maxBlockAgeMs: 10000, reviewReference: 'synthetic-review',
    topology: { kind: 'proxy', implementationSlot: slot, implementation, implementationRuntimeHash: runtime, authoritySlot: h('4'), authorityWord: word(admin) } })
  const policyJson = JSON.stringify({ version: 1, reviewReference: 'synthetic-review', reviewedAt: at - 1000, expiresAt: at + 10000,
    maximumL1AgeMs: 10000, maximumL2AgeMs: 10000, contracts: [contract(rollup, h('1')), contract(rollup, h('2')), contract(admin, h('1'))], authorityIds: ['one', 'two'] })
  return { calls, read: checkpointAcquisition({ policyJson, expectedDigest: sha256(toHex(policyJson)), providers: [peer('one'), peer('two')],
    l2: peer('l2', true), enabled: async () => true, now: () => at }),
    prior: { number: header.number, hash: header.hash, l1Number: '0x50', l1Hash: h('d') } }
}
it('composes real Guardian contract verification with bounded checkpoint acquisition', async () => {
  const f = fixture(), result = await f.read(f.prior)
  expect(result).toMatchObject({ status: 'observed-candidate', executionEnabled: false, nextReference: { number: header.number, hash: header.hash } })
  expect(f.calls.filter(c => c.method === 'eth_getCode')).toHaveLength(12)
  expect(f.calls.filter(c => c.method === 'eth_getStorageAt')).toHaveLength(12)
  expect(result!.calls).toBeLessThanOrEqual(96)
  expect(f.calls.every(c => !/send|sign|broadcast/.test(c.method))).toBe(true)
})
it.each(['runtime', 'authority'] as const)('denies %s drift through real Guardian before log discovery', async drift => {
  const f = fixture(drift)
  expect(await f.read(f.prior)).toBeNull()
  expect(f.calls.some(c => c.method === 'eth_getLogs')).toBe(false)
})
