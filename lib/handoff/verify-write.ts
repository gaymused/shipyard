import 'server-only'
import { sha256, bytesToHex, isAddress } from 'viem'
import type { NetworkId } from '@/types'
import { createReadClient, checkedAddress, checkedHash } from '@/lib/genlayer/client'
import { readEnvironmentIdentity } from '@/lib/genlayer/environment'
import { record } from '@/lib/genlayer/rpc'
import { consensusOutcome, hasAcceptedExecution } from '@/lib/genlayer/execution'

export type ExpectedWrite = {
  network: NetworkId
  environmentId: string
  sender: string
  address: string
  calldata: string
  valueBaseUnits: string
  maximumInitialDeposit: string
  sourceHash: string
}
function quantity(value: unknown): bigint | null {
  if (typeof value === 'number' && (!Number.isSafeInteger(value) || value < 0)) return null
  if (!['string', 'bigint', 'number'].includes(typeof value)) return null
  const text = String(value)
  return /^\d{1,78}$/.test(text) && BigInt(text) < 2n ** 256n ? BigInt(text) : null
}
type Dependencies = { reader: typeof createReadClient; identity: typeof readEnvironmentIdentity }
/** Original caller intent is authoritative, never a
 * returned browser envelope. Explicitly limited to the qualified Studio layout. */
export async function verifyAgentWrite(
  hash: string,
  expected: ExpectedWrite,
  overrides: Partial<Dependencies> = {}
) {
  if (!['studionet', 'studio-dev'].includes(expected.network))
    return { status: 'unsupported', intentMatched: false }
  if (
    !isAddress(expected.sender) ||
    !isAddress(expected.address) ||
    !/^0x[0-9a-f]{64}$/i.test(expected.sourceHash) ||
    !new RegExp('^' + expected.network + ':0x[0-9a-f]{64}$').test(expected.environmentId) ||
    !/^0x(?:[0-9a-f]{2}){1,8192}$/i.test(expected.calldata) ||
    quantity(expected.valueBaseUnits) === null ||
    quantity(expected.maximumInitialDeposit) === null
  )
    throw new Error('Original caller intent is incomplete or unsupported.')
  const dependencies = {
      reader: createReadClient,
      identity: readEnvironmentIdentity,
      ...overrides
    },
    id = checkedHash(hash).toLowerCase()
  try {
    if ((await dependencies.identity(expected.network)) !== expected.environmentId)
      return { status: 'environment-changed', intentMatched: false }
    const client = await dependencies.reader(expected.network),
      tx = await client.getTransaction({ hash: checkedHash(id) }),
      raw = record(tx),
      data = record(raw.data)
    if (raw.typeHex !== 2) return { status: 'unsupported-transaction-layout', intentMatched: false }
    const code = await client.getContractCodeBytes(checkedAddress(expected.address))
    if ((await dependencies.identity(expected.network)) !== expected.environmentId)
      return { status: 'environment-changed', intentMatched: false }
    const calldata = record(data.calldata).raw
    const bytes =
      Array.isArray(calldata) &&
      calldata.length <= 8192 &&
      calldata.every((item) => Number.isInteger(item) && item >= 0 && item <= 255)
        ? Uint8Array.from(calldata)
        : null
    const initialDeposit = quantity(data.fee_value),
      value = quantity(data.user_value)
    const checks = {
      hash: typeof raw.hash === 'string' && raw.hash.toLowerCase() === id,
      sender:
        typeof tx.sender === 'string' && tx.sender.toLowerCase() === expected.sender.toLowerCase(),
      target:
        typeof tx.recipient === 'string' &&
        tx.recipient.toLowerCase() === expected.address.toLowerCase(),
      calldata: !!bytes && bytesToHex(bytes).toLowerCase() === expected.calldata.toLowerCase(),
      transferredValue: value !== null && value === quantity(expected.valueBaseUnits),
      initialDeposit:
        initialDeposit !== null && initialDeposit <= quantity(expected.maximumInitialDeposit)!,
      currentSource: sha256(code).toLowerCase() === expected.sourceHash.toLowerCase()
    }
    if (!Object.values(checks).every(Boolean))
      return { status: 'intent-mismatch', intentMatched: false, checks }
    const finalized = tx.statusName === 'FINALIZED',
      accepted = hasAcceptedExecution(tx)
    return {
      status: finalized
        ? accepted
          ? 'successful-finalized'
          : 'unsuccessful-or-unresolved-finalized'
        : tx.statusName === 'CANCELED'
          ? 'cancelled'
          : 'pending',
      intentMatched: true,
      checks,
      consensusOutcome: consensusOutcome(tx),
      executionResult: tx.txExecutionResultName ?? null,
      scope:
        'Fresh read-only Studio observation. Current source bytes match; this is not a cryptographic proof of historical code, validator reasoning, or arbitrary contract effects.'
    }
  } catch {
    return { status: 'unavailable', intentMatched: false }
  }
}
