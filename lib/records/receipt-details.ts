import { abi } from 'genlayer-js'
import type { CalldataEncodable } from 'genlayer-js/types'
import { bytesToHex } from 'viem'
import { record } from '@/lib/genlayer/rpc'
import { settledFeeAmounts } from '@/lib/genlayer/fees'

const MAX_BYTES = 8192
export type ReceiptDetails = {
  version: 1
  inputs: { encoding: 'genlayer-calldata'; hex: string; source: string } | null
  result: { encoding: 'genvm-result'; base64: string; code: string } | null
  fees: { deposited: string; consumed: string; refunded: string; scope: string } | null
  transferredValue: string | null
}

function exactQuantity(value: unknown): string | null {
  if (typeof value === 'number' && (!Number.isSafeInteger(value) || value < 0)) return null
  if (!['string', 'number', 'bigint'].includes(typeof value)) return null
  const text = String(value)
  return /^\d{1,78}$/.test(text) && BigInt(text) < 2n ** 256n ? BigInt(text).toString() : null
}

/** Retain public calldata and return bytes, never complete validator receipts,
 * logs, reasoning, snapshots, signatures, or provider configuration. */
export function receiptDetails(transaction: unknown): ReceiptDetails {
  const tx = record(transaction),
    data = record(tx.data),
    calldata = record(data.calldata)
  let inputs: ReceiptDetails['inputs'] = null
  const raw = calldata.raw
  if (
    Array.isArray(raw) &&
    raw.length > 0 &&
    raw.length <= MAX_BYTES &&
    raw.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255)
  ) {
    inputs = {
      encoding: 'genlayer-calldata',
      hex: bytesToHex(Uint8Array.from(raw)),
      source: 'rpc-calldata-bytes'
    }
  } else if (!Object.hasOwn(calldata, 'raw')) {
    const decoded = record(tx.txDataDecoded)
    if (decoded.type === 'call' && decoded.callData !== undefined) {
      try {
        const bytes = abi.calldata.encode(decoded.callData as CalldataEncodable)
        if (bytes.length > 0 && bytes.length <= MAX_BYTES)
          inputs = {
            encoding: 'genlayer-calldata',
            hex: bytesToHex(bytes),
            source: 'sdk-decoded-call-reencoded'
          }
      } catch {
        /* Unsupported decoded values remain unavailable. */
      }
    }
  }
  const receipts = record(tx.consensus_data).leader_receipt
  const leader = record(Array.isArray(receipts) ? receipts[0] : receipts)
  const candidate = typeof leader.result === 'string' ? leader.result : record(leader.result).raw
  let result: ReceiptDetails['result'] = null
  if (
    typeof candidate === 'string' &&
    candidate.length <= 4 * Math.ceil(MAX_BYTES / 3) &&
    /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(candidate)
  ) {
    try {
      const bytes = atob(candidate)
      const code = ['return', 'rollback', 'contract_error', 'error', 'none', 'no_leaders'][
        bytes.charCodeAt(0)
      ]
      if (bytes.length > 0 && bytes.length <= MAX_BYTES && code && btoa(bytes) === candidate)
        result = { encoding: 'genvm-result', base64: candidate, code }
    } catch {
      /* Invalid encodings are not evidence. */
    }
  }
  const settled = settledFeeAmounts(data)
  const fees =
    settled.consumedFees !== undefined && settled.refundedFees !== undefined
      ? {
          deposited: (BigInt(settled.consumedFees) + BigInt(settled.refundedFees)).toString(),
          consumed: settled.consumedFees,
          refunded: settled.refundedFees,
          scope:
            'Aggregate settled protocol fees for all contributors; excludes transferred value and wallet gas. No individual refund attribution.'
        }
      : null
  return { version: 1, inputs, result, fees, transferredValue: exactQuantity(data.user_value) }
}

/** The Studio SDK returns readable calldata as JSON text. Only use the bounded
 * method name here; exact input evidence is retained separately as bytes. */
export function observedMethod(value: unknown): string | null {
  try {
    const decoded = typeof value === 'string' && value.length <= 16384 ? JSON.parse(value) : value
    const candidate = decoded instanceof Map ? decoded.get('') : record(decoded)['']
    return typeof candidate === 'string' && candidate.length > 0 && candidate.length <= 200
      ? candidate
      : null
  } catch {
    return null
  }
}

export function readReceiptDetails(value: unknown): ReceiptDetails | null {
  try {
    const input = record(value)
    if (
      input.version !== 1 ||
      Object.keys(input).some(
        (key) => !['version', 'inputs', 'result', 'fees', 'transferredValue'].includes(key)
      )
    )
      return null
    const inputs = record(input.inputs),
      result = record(input.result),
      fees = record(input.fees)
    const reconstructed = receiptDetails({
      data: {
        calldata:
          typeof inputs.hex === 'string' && /^0x(?:[0-9a-f]{2}){1,8192}$/.test(inputs.hex)
            ? {
                raw: Array.from(inputs.hex.slice(2).match(/../g) ?? [], (byte) =>
                  parseInt(byte, 16)
                )
              }
            : {},
        user_value: input.transferredValue
      },
      consensus_data: { leader_receipt: { result: result.base64 } }
    })
    if (input.inputs !== null) {
      if (
        inputs.encoding !== 'genlayer-calldata' ||
        !reconstructed.inputs ||
        !['rpc-calldata-bytes', 'sdk-decoded-call-reencoded'].includes(String(inputs.source))
      )
        return null
      reconstructed.inputs.source = String(inputs.source)
    }
    if (
      input.result !== null &&
      (result.encoding !== 'genvm-result' ||
        reconstructed.result?.code !== result.code ||
        !reconstructed.result)
    )
      return null
    if (input.fees !== null) {
      const deposited = exactQuantity(fees.deposited),
        consumed = exactQuantity(fees.consumed),
        refunded = exactQuantity(fees.refunded)
      if (
        deposited === null ||
        consumed === null ||
        refunded === null ||
        BigInt(consumed) + BigInt(refunded) !== BigInt(deposited)
      )
        return null
      reconstructed.fees = {
        deposited,
        consumed,
        refunded,
        scope:
          'Aggregate settled protocol fees for all contributors; excludes transferred value and wallet gas. No individual refund attribution.'
      }
    }
    return reconstructed
  } catch {
    return null
  }
}
