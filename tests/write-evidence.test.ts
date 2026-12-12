import { describe, expect, it, vi } from 'vitest'
import { TransactionStatus, ExecutionResult, type GenLayerTransaction } from 'genlayer-js/types'
import type { GenLayerClient } from '@/lib/genlayer/client'
import { inspectWrite } from '@/lib/records/write-evidence'
const hash = `0x${'1'.repeat(64)}` as const,
  account = `0x${'2'.repeat(40)}` as const,
  address = `0x${'3'.repeat(40)}` as const
const tx = {
  hash,
  typeHex: 2,
  sender: account,
  recipient: address,
  statusName: TransactionStatus.FINALIZED,
  txExecutionResultName: ExecutionResult.FINISHED_WITH_RETURN,
  lifecycle: { state: 'finalized', outcome: 'accepted' },
  data: { calldata: { readable: { '': 'set_value' } } }
} as unknown as GenLayerTransaction
const fixture = (transaction = tx) => ({
  reader: vi.fn(
    async () => ({ getTransaction: async () => transaction }) as unknown as GenLayerClient
  ),
  verify: vi.fn(async () => ({
    networkId: 'studionet' as const,
    chainId: 61999,
    deploymentId: 'test',
    deploymentFingerprint: 'test',
    checkedAt: 0,
    feesEnabled: true
  })),
  rpc: vi.fn(async () => ({ hash: `0x${'a'.repeat(64)}` }))
})
describe('server write lifecycle observations', () => {
  it('records a finalized undetermined write as failed despite a successful VM return', async () => {
    const result = await inspectWrite(
      'studionet',
      hash,
      fixture({ ...tx, lifecycle: { state: 'finalized', outcome: 'undetermined' } })
    )
    expect(result.status).toBe('observed')
    if (result.status === 'observed')
      expect(result.evidence).toMatchObject({
        phase: 'failed',
        successful: false,
        execution_result: 'FINISHED_WITH_RETURN'
      })
  })
  it('records actual RPC sender, target, supported method, and final execution', async () => {
    const result = await inspectWrite('studionet', hash, fixture())
    expect(result.status).toBe('observed')
    if (result.status === 'observed')
      expect(result.evidence).toMatchObject({
        sender: account,
        address,
        method: 'set_value',
        phase: 'finalized',
        successful: true
      })
  })
  it('does not invent a method or treat an unknown finalized execution result as success', async () => {
    const result = await inspectWrite(
      'studionet',
      hash,
      fixture({ ...tx, txExecutionResultName: undefined, data: {} })
    )
    if (result.status !== 'observed') throw new Error('Missing observation')
    expect(result.evidence).toMatchObject({ method: null, phase: 'unresolved', successful: false })
  })
  it('reads the actual Studio JSON-text calldata representation', async () => {
    const result = await inspectWrite(
      'studionet',
      hash,
      fixture({
        ...tx,
        data: { calldata: { readable: '{"":"set_value","args":["observed"]}', raw: [0] } }
      })
    )
    if (result.status !== 'observed') throw new Error('Missing observation')
    expect(result.evidence.method).toBe('set_value')
    expect(result.receipt.inputs?.source).toBe('rpc-calldata-bytes')
  })
  it('rejects mismatched hashes and unqualified cross-environment layouts', async () => {
    expect(await inspectWrite('studionet', `0x${'9'.repeat(64)}`, fixture())).toMatchObject({
      status: 'rejected'
    })
    expect(await inspectWrite('testnet-bradbury', hash, fixture())).toMatchObject({
      status: 'rejected'
    })
  })
})
