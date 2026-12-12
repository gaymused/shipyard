import { describe, expect, it } from 'vitest'
import { settledFeeAmounts } from '@/lib/genlayer/fees'

const receipt = (overrides: Record<string, unknown> = {}) => ({
  fee_accounting: {
    version: 2,
    status: 'settled',
    paid_fee_value: 2365560000018429,
    total_refunded: 2286931750017606,
    appeal_bonds_total: 0,
    appeal_bonds_payout_total: 0,
    top_ups: [{ amount: '2365560000018429' }],
    ...overrides
  }
})

describe('Studio settlement fee accounting', () => {
  it('reports consumed protocol fees and refund from exact settled amounts', () => {
    expect(settledFeeAmounts(receipt())).toEqual({
      consumedFees: '78628250000823',
      refundedFees: '2286931750017606'
    })
  })
  it('preserves precision for decimal strings larger than safe JSON numbers', () => {
    expect(
      settledFeeAmounts(
        receipt({
          paid_fee_value: '1000000000000000000',
          total_refunded: '999999999999999999',
          top_ups: [{ amount: '1000000000000000000' }]
        })
      )
    ).toEqual({ consumedFees: '1', refundedFees: '999999999999999999' })
    expect(settledFeeAmounts(receipt({ paid_fee_value: Number.MAX_SAFE_INTEGER + 1 }))).toEqual({})
  })
  it('accounts for the observed settled top-up as aggregate protocol totals', () => {
    expect(
      settledFeeAmounts(
        receipt({
          paid_fee_value: '2602116000036858',
          total_refunded: '2522721250036035',
          top_ups: [{ amount: '2365560000018429' }, { amount: '236556000018429' }]
        })
      )
    ).toEqual({ consumedFees: '79394750000823', refundedFees: '2522721250036035' })
  })
  it.each([
    { version: 1 },
    { status: 'pending' },
    { paid_fee_value: -1 },
    { total_refunded: '999999999999999999' },
    { total_refunded: '1.1' },
    { appeal_bonds_total: 1 },
    { appeal_bonds_payout_total: 1 },
    { top_ups: [] },
    { top_ups: [{ amount: 1 }, { amount: 2 }] },
    { top_ups: [{ amount: '2365560000018429' }, { amount: 'invalid' }] },
    { top_ups: [{ amount: (2n ** 256n - 1n).toString() }, { amount: '1' }] },
    { top_ups: [{ amount: '1' }] }
  ])('keeps unqualified accounting unknown: %j', (overrides) => {
    expect(settledFeeAmounts(receipt(overrides))).toEqual({})
  })
})
