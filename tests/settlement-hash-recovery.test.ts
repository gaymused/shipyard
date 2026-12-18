import { expect, it, vi } from 'vitest'
import { encodeAbiParameters, encodeEventTopics, parseAbi } from 'viem'
import { chains, createClient } from 'genlayer-js'
import { trackTransaction } from '@/lib/genlayer/transactions'
import { deploymentFingerprint } from '@/lib/genlayer/chains'
import { NETWORKS } from '@/lib/genlayer/networks'
import type { GenLayerClient } from '@/lib/genlayer/client'
import type { TransactionRecord } from '@/lib/genlayer/transaction-store'

const settlement = `0x${'1'.repeat(64)}`
const txId = `0x${'2'.repeat(64)}` as const
const blockHash = `0x${'3'.repeat(64)}` as const
const account = `0x${'4'.repeat(40)}`
const createdEvent = parseAbi(['event CreatedTransaction(bytes32 indexed txId, uint256 txSlot)'])
function fixture(networkId: 'testnet-clarke' | 'testnet-bradbury' = 'testnet-clarke') {
  const chain = networkId === 'testnet-clarke' ? chains.testnetClarke : chains.testnetBradbury
  const initial = { id: 'original', networkId, hash: settlement,
    hashKind: 'settlement', account, kind: 'write', phase: 'submitted', successful: false,
    createdAt: 1, updatedAt: 1 } as TransactionRecord
  const log = { address: chain.consensusMainContract!.address, data: '0x',
    topics: encodeEventTopics({ abi: chain.consensusMainContract!.abi, eventName: 'NewTransaction',
      args: { txId, recipient: account, activator: account } }),
    removed: false, transactionHash: settlement, blockHash, blockNumber: '0xa', transactionIndex: '0x0' }
  const receipt = { transactionHash: settlement, from: account, to: chain.consensusMainContract!.address, status: '0x1', blockHash,
    blockNumber: '0xa', transactionIndex: '0x0', logs: [log] }
  const block = { hash: blockHash, number: '0xa', transactions: [settlement] }
  const client = { ...createClient({ chain }), getTransaction: vi.fn(async () => ({ sender: account,
    hash: txId, statusName: 'FINALIZED', txExecutionResultName: 'FINISHED_WITH_RETURN',
    lifecycle: { state: 'finalized', outcome: 'accepted' } })) } as unknown as GenLayerClient
  const verified = { networkId, deploymentId: NETWORKS[networkId].deploymentId, deploymentFingerprint: deploymentFingerprint(chain),
    chainId: 4221, checkedAt: 1, feesEnabled: true }
  return { initial, log, receipt, block, client, verified }
}
it.each(['testnet-clarke', 'testnet-bradbury'] as const)('resolves a canonical original settlement receipt for %s', async (id) => {
  const f = fixture(id)
  f.initial.successful = true
  const persist = vi.fn()
  const result = await trackTransaction(f.initial, {}, {
    verify: vi.fn(async () => f.verified), reader: async () => f.client, persist, now: () => 1,
    settlementRpc: async (_url, method) => method === 'eth_getTransactionReceipt' ? f.receipt : f.block,
  }, 0)
  expect(result.hash).toBe(txId)
  expect(result.settlementHash).toBe(settlement)
  expect(persist.mock.calls[0][0].successful).toBe(false)
  expect(persist.mock.calls[0][0].phase).toBe('submitted')
})
it('preserves original unresolved hash for forged identity, invalid status, wrong inclusion, reorg or duplicate creation', async () => {
  for (const defect of ['hash', 'sender', 'target', 'status', 'boxed-status', 'huge-block', 'huge-index', 'block', 'inclusion', 'removed', 'duplicate', 'malformed-extra', 'wrong-consensus', 'reorg']) {
    const f = fixture()
    if (defect === 'hash') f.receipt.transactionHash = txId
    if (defect === 'sender') f.receipt.from = `0x${'5'.repeat(40)}`
    if (defect === 'target') f.receipt.to = `0x${'5'.repeat(40)}`
    if (defect === 'status') f.receipt.status = 'success'
    if (defect === 'boxed-status') f.receipt.status = { toString: () => '0x1' } as unknown as string
    if (defect === 'huge-block') f.receipt.blockNumber = `0x${'a'.repeat(65)}`
    if (defect === 'huge-index') f.receipt.transactionIndex = `0x${'a'.repeat(65)}`
    if (defect === 'block') f.block.hash = txId
    if (defect === 'inclusion') f.block.transactions = [txId]
    if (defect === 'removed') f.log.removed = true
    if (defect === 'duplicate') f.receipt.logs.push({ ...f.log })
    if (defect === 'malformed-extra') f.receipt.logs.push({ ...f.log, data: 'invalid' })
    if (defect === 'wrong-consensus') f.log.address = `0x${'5'.repeat(40)}`
    let blocks = 0
    const result = await trackTransaction(f.initial, {}, {
      verify: vi.fn(async () => f.verified), reader: async () => f.client, persist: vi.fn(), now: () => 1,
      settlementRpc: async (_url, method, params) => method === 'eth_getTransactionReceipt' ? f.receipt :
        defect === 'reorg' && params?.[0] !== 'finalized' && ++blocks > 1 ? { ...f.block, hash: txId } : f.block,
    }, 0)
    expect(result.hash, defect).toBe(settlement)
    expect(result.hashKind, defect).toBe('settlement')
    expect(result.phase, defect).toBe('unresolved')
    expect(f.client.getTransaction, defect).not.toHaveBeenCalled()
  }
})
it('records a revert only after validating the original hash, submitter and canonical inclusion', async () => {
  for (const forged of [false, true]) {
    const f = fixture()
    f.receipt.status = '0x0'
    if (forged) f.receipt.transactionHash = txId
    const result = await trackTransaction(f.initial, {}, {
      verify: vi.fn(async () => f.verified), reader: async () => f.client, persist: vi.fn(), now: () => 1,
      settlementRpc: async (_url, method) => method === 'eth_getTransactionReceipt' ? f.receipt : f.block,
    }, 0)
    expect(result.phase).toBe(forged ? 'unresolved' : 'failed')
    expect(result.hash).toBe(settlement)
  }
})
it('accepts paired creation events only when they agree on the exact transaction ID', async () => {
  for (const pairedId of [txId, blockHash] as const) {
    const f = fixture()
    f.receipt.logs.push({ ...f.log,
      topics: encodeEventTopics({ abi: createdEvent, eventName: 'CreatedTransaction', args: { txId: pairedId } }),
      data: encodeAbiParameters([{ type: 'uint256' }], [1n]),
    })
    const result = await trackTransaction(f.initial, {}, {
      verify: vi.fn(async () => f.verified), reader: async () => f.client, persist: vi.fn(), now: () => 1,
      settlementRpc: async (_url, method) => method === 'eth_getTransactionReceipt' ? f.receipt : f.block,
    }, 0)
    expect(result.hash).toBe(pairedId === txId ? txId : settlement)
  }
})
it('retains pre-final settlement success and revert as unresolved', async () => {
  for (const status of ['0x0', '0x1']) {
    for (const finalized of [{ number: '0x9', hash: blockHash }, { number: '0xa', hash: txId }]) {
      const f = fixture()
      f.receipt.status = status
      const result = await trackTransaction(f.initial, {}, {
        verify: vi.fn(async () => f.verified), reader: async () => f.client, persist: vi.fn(), now: () => 1,
        settlementRpc: async (_url, method, params) => method === 'eth_getTransactionReceipt' ? f.receipt :
          params?.[0] === 'finalized' ? finalized : f.block,
      }, 0)
      expect(result.phase).toBe('unresolved')
      expect(result.hash).toBe(settlement)
    }
  }
})
it('keeps the original identity if persistence of the upgraded record fails', async () => {
  const f = fixture()
  const result = await trackTransaction(f.initial, {}, {
    verify: vi.fn(async () => f.verified), reader: async () => f.client, now: () => 1,
    persist: item => { if (item.hashKind === 'genlayer') throw new Error('unavailable storage') },
    settlementRpc: async (_url, method) => method === 'eth_getTransactionReceipt' ? f.receipt : f.block,
  }, 0)
  expect(result.hash).toBe(settlement)
  expect(result.hashKind).toBe('settlement')
  expect(result.phase).toBe('unresolved')
})

it.each(['testnet-clarke', 'testnet-bradbury'] as const)('retains the original %s hash when the sibling deployment owns the receipt', async (id) => {
  const f = fixture(id)
  const other = fixture(id === 'testnet-clarke' ? 'testnet-bradbury' : 'testnet-clarke')
  const result = await trackTransaction(f.initial, {}, {
    verify: vi.fn(async () => f.verified), reader: async () => f.client, persist: vi.fn(), now: () => 1,
    settlementRpc: async () => other.receipt,
  }, 0)
  expect(result).toMatchObject({ networkId: id, hash: settlement, phase: 'unresolved' })
  expect(f.client.getTransaction).not.toHaveBeenCalled()
})

it.each(['testnet-clarke', 'testnet-bradbury'] as const)('denies sibling %s receipt readers before querying a hash', async (id) => {
  const current = fixture(id), foreign = fixture(id === 'testnet-clarke' ? 'testnet-bradbury' : 'testnet-clarke')
  const settlementRpc = vi.fn()
  const result = await trackTransaction(current.initial, {}, {
    verify: vi.fn(async () => current.verified), reader: async () => foreign.client,
    persist: vi.fn(), settlementRpc
  }, 0)
  expect(result).toMatchObject({ networkId: id, hash: settlement, phase: 'unresolved' })
  expect(settlementRpc).not.toHaveBeenCalled()
  expect(foreign.client.getTransaction).not.toHaveBeenCalled()
})
