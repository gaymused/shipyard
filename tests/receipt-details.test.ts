import { describe, expect, it } from 'vitest'
import { abi } from 'genlayer-js'
import { CalldataAddress } from 'genlayer-js/types'
import type { CalldataEncodable } from 'genlayer-js/types'
import { hexToBytes } from 'viem'
import { observedMethod, receiptDetails, readReceiptDetails } from '@/lib/records/receipt-details'
import { decisionReceipt } from '@/lib/records/decision-receipt'

describe('bounded exact public receipt evidence', () => {
  it('preserves integer, bytes, address, map, null and string distinctions in SDK calldata', () => {
    const call = new Map<string, CalldataEncodable>([
      ['', 'save'],
      [
        'args',
        [
          2n ** 128n,
          '340282366920938463463374607431768211456',
          new Uint8Array([1, 2]),
          '0x0102',
          new CalldataAddress(hexToBytes(`0x${'1'.repeat(40)}`)),
          null
        ]
      ]
    ])
    const details = receiptDetails({ txDataDecoded: { type: 'call', callData: call } })
    expect(details.inputs?.source).toBe('sdk-decoded-call-reencoded')
    const decoded = abi.calldata.decode(hexToBytes(details.inputs!.hex as `0x${string}`))
    expect(abi.calldata.encode(decoded)).toEqual(abi.calldata.encode(call))
    expect(observedMethod(call)).toBe('save')
    expect(observedMethod('{"":"save","args":[]}')).toBe('save')
    expect(observedMethod('{invalid')).toBeNull()
  })
  it('retains only allowlisted return bytes and settled aggregate fees, excluding reasoning', () => {
    const details = receiptDetails({
      data: {
        calldata: { raw: [14, 0, 36, 102, 97, 105, 108] },
        user_value: '7',
        fee_accounting: {
          version: 2,
          status: 'settled',
          paid_fee_value: '100',
          total_refunded: '60',
          appeal_bonds_total: 0,
          appeal_bonds_payout_total: 0,
          top_ups: [{ amount: 100 }]
        }
      },
      consensus_data: {
        leader_receipt: [
          {
            result: { raw: 'AmV4aXRfY29kZSAx' },
            reasoning: 'private leader reasoning',
            node_config: { credential: 'never retain' }
          }
        ]
      },
      result: 1
    })
    expect(details.result).toEqual({
      encoding: 'genvm-result',
      base64: 'AmV4aXRfY29kZSAx',
      code: 'contract_error'
    })
    expect(details.fees).toMatchObject({ deposited: '100', consumed: '40', refunded: '60' })
    expect(details.transferredValue).toBe('7')
    expect(JSON.stringify(details)).not.toMatch(/private leader|credential|never retain/)
    expect(readReceiptDetails(details)).toEqual(details)
    const receipt = decisionReceipt({ phase: 'failed', successful: false }, {}, null, {
      phase: 'failed',
      details,
      digest: 'digest',
      observed_at: 'recorded-time'
    })
    expect(receipt.inputs?.hex).toBe('0x0e00246661696c')
    expect(receipt.observation.successful).toBe(false)
    expect(receipt.receiptObservation?.observedAt).toBe('recorded-time')
    expect(receipt.fees.consumed).toBe('40')
  })
  it('rejects oversized, ambiguous, unsafe and unqualified encodings and mismatched snapshots', () => {
    const details = receiptDetails({
      data: { calldata: { raw: Array(8193).fill(0) }, user_value: Number.MAX_SAFE_INTEGER + 1 },
      result: 1,
      consensus_data: { leader_receipt: { result: { raw: '%%%secret' } } }
    })
    expect(details.inputs).toBeNull()
    expect(details.result).toBeNull()
    expect(details.fees).toBeNull()
    expect(details.transferredValue).toBeNull()
    expect(readReceiptDetails({ ...details, privateReasoning: 'secret' })).toBeNull()
    expect(
      readReceiptDetails({ ...details, fees: { deposited: '10', consumed: '6', refunded: '5' } })
    ).toBeNull()
    expect(
      readReceiptDetails({
        ...details,
        result: { encoding: 'genvm-result', base64: 'AmV4aXRfY29kZSAx', code: 'return' }
      })
    ).toBeNull()
    expect(
      decisionReceipt({ phase: 'finalized' }, {}, null, { phase: 'failed', details })
        .receiptObservation
    ).toBeNull()
  })
})
