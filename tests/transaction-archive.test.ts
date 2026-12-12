import { describe, expect, it } from 'vitest'
import {
  importTransactionArchive,
  parseTransactionArchive
} from '@/lib/genlayer/transaction-archive'
import {
  readTransactions,
  transactionKey,
  TRANSACTION_STORAGE_KEY
} from '@/lib/genlayer/transaction-store'
const hash = `0x${'1'.repeat(64)}`
const item = {
  version: 1,
  id: transactionKey('studionet', hash),
  hash,
  networkId: 'studionet',
  deploymentId: 'studionet:consensus-v0.6',
  account: `0x${'2'.repeat(40)}`,
  kind: 'deploy',
  createdAt: 1000,
  updatedAt: 2000,
  phase: 'finalized',
  successful: true,
  consensusOutcome: 'accepted',
  contractAddress: `0x${'3'.repeat(40)}`,
  consumedFees: '123',
  refundedFees: '456',
  fees: { deposit: '1000', value: '0' },
  recoveryHashes: [{ action: 'appeal', hash, submittedAt: 1500 }]
}
const archive = (records: unknown[]) =>
  JSON.stringify({ kind: 'shipyard-transactions', version: 1, records })
describe('transaction archive provenance', () => {
  it('preserves an older saved identity while requiring its successful outcome to be rechecked', () => {
    const { consensusOutcome: _oldMissing, ...old } = item
    const records = readTransactions({ getItem: () => JSON.stringify([old]) })
    expect(records[0]).toMatchObject({
      id: item.id,
      hash: item.hash,
      phase: 'unresolved',
      successful: false
    })
    expect(records[0].error).toContain('predates explicit consensus checks')
  })
  it('imports identity without trusting terminal, accounting, address, or recovery claims', () => {
    const [parsed] = parseTransactionArchive(archive([item]), 3000)
    expect(parsed).toMatchObject({
      hash,
      phase: 'unresolved',
      successful: false,
      provenance: 'imported-archive'
    })
    expect(parsed.contractAddress).toBeUndefined()
    expect(parsed.consumedFees).toBeUndefined()
    expect(parsed.recoveryHashes).toBeUndefined()
  })
  it('rejects changed environments, duplicate identities, malformed fees, and oversized archives', () => {
    expect(() => parseTransactionArchive(archive([{ ...item, networkId: 'studio-dev' }]))).toThrow(
      /invalid/
    )
    expect(() => parseTransactionArchive(archive([item, item]))).toThrow(/duplicate/)
    expect(() =>
      parseTransactionArchive(archive([{ ...item, fees: { deposit: '-1', value: '0' } }]))
    ).toThrow(/invalid/)
    expect(() => parseTransactionArchive(' '.repeat(2_097_153))).toThrow(/limit/)
  })
  it('writes one additive batch and retains the browser observation when an ID already exists', () => {
    const values = new Map([[TRANSACTION_STORAGE_KEY, JSON.stringify([item])]])
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value)
      }
    }
    expect(
      importTransactionArchive(parseTransactionArchive(archive([item]), 3000), storage)
    ).toEqual({ imported: 0, existing: 1 })
    expect(JSON.parse(values.get(TRANSACTION_STORAGE_KEY)!)[0].phase).toBe('finalized')
  })
})
