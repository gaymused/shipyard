import { describe, expect, it } from 'vitest'
import { operationsSummary } from '@/lib/workspaces/operations-summary'

describe('bounded recorded workspace settlement', () => {
  const transaction = {
    environment_id: 'studionet:original',
    tx_id: 'same-hash',
    phase: 'failed',
    successful: false,
    observed_at: '2026-12-11T10:00:00Z'
  }
  const details = {
    version: 1,
    inputs: null,
    result: null,
    transferredValue: null,
    fees: { deposited: '100000000000000000000', consumed: '1', refunded: '99999999999999999999' }
  }
  it('selects only the latest exact-environment receipt and preserves large-integer accounting', () => {
    const snapshot = {
      environment_id: transaction.environment_id,
      tx_id: transaction.tx_id,
      phase: 'failed',
      details,
      observed_at: transaction.observed_at
    }
    const result = operationsSummary(
      [transaction, transaction],
      [
        snapshot,
        {
          ...snapshot,
          environment_id: 'studionet:other',
          details: { ...details, fees: { deposited: '10', consumed: '10', refunded: '0' } }
        }
      ]
    )
    expect(result.observations).toBe(1)
    expect(result.phases).toEqual({ failed: 1 })
    expect(result.settlement).toMatchObject({
      covered: 1,
      missing: 0,
      deposited: '100000000000000000000',
      consumed: '1',
      refunded: '99999999999999999999'
    })
  })
  it('does not treat a stale phase, malformed latest receipt or absent settlement as zero', () => {
    const snapshot = { ...transaction, details }
    expect(
      operationsSummary([transaction], [{ ...snapshot, phase: 'finalized' }]).settlement
    ).toMatchObject({ covered: 0, missing: 1, consumed: null })
    expect(
      operationsSummary(
        [transaction],
        [{ ...snapshot, observed_at: '2026-12-11T10:10:00Z', details: { version: 99 } }, snapshot]
      ).settlement
    ).toMatchObject({ covered: 0, missing: 1, refunded: null })
    expect(operationsSummary([], []).settlement.consumed).toBeNull()
  })
})
