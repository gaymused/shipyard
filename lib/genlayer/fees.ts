import type { FeeEstimateOptions, TransactionFeeEstimate } from 'genlayer-js/types'
import { record } from './rpc'
import { keccak256, toHex } from 'viem'
import { qualificationDecision, type QualificationEvidence, type QualificationIdentity } from './qualification'
import type { NetworkId } from '@/types'
import { NETWORKS } from './networks'

export type FeePosture = 'low' | 'standard' | 'high'
export const APPEAL_ROUNDS: Record<FeePosture, bigint> = { low: 1n, standard: 3n, high: 5n }
export interface FeeProfileEntry {
  leaderTimeunitsAllocation: string
  validatorTimeunitsAllocation: string
  executionBudgetPerRound: string
  totalMessageFees?: string
  rotationsPerRound?: string
}
export interface FeeProfile {
  version: 1
  network?: string
  measuredAt?: string
  sourceHash?: string
  deploy?: FeeProfileEntry
  methods: Record<string, FeeProfileEntry>
  /** Metadata supplied by a file is a claim, never trusted qualification. */
  chainId?: number
  observationScope?: string
}

export function assertFeeProfileDeployment(profile: FeeProfile, networkId: NetworkId): void {
  const network = NETWORKS[networkId]
  if (profile.network && profile.network !== networkId)
    throw new Error('This profile declares a different deployment.')
  if (network.addressManager && !profile.network)
    throw new Error('This shared-chain profile must name the selected deployment.')
  if (profile.chainId !== undefined && profile.chainId !== network.chainId)
    throw new Error('This profile declares a different chain.')
}

export function feeAllocationDigest(value: FeeProfileEntry): string {
  return keccak256(toHex(JSON.stringify([
    value.leaderTimeunitsAllocation, value.validatorTimeunitsAllocation,
    value.executionBudgetPerRound, value.totalMessageFees ?? null, value.rotationsPerRound ?? null
  ])))
}

/** trustedEvidence must come from reviewed local evidence, never the imported file. */
export function feeProfileTrust(
  value: FeeProfileEntry,
  target: QualificationIdentity,
  trustedEvidence?: QualificationEvidence & { allocationDigest: string },
  now = Date.now()
): { status: 'measured-qualified' | 'imported-estimate'; reason: string } {
  if (!trustedEvidence || trustedEvidence.allocationDigest !== feeAllocationDigest(value))
    return { status: 'imported-estimate', reason: 'No trusted observation matches these allocations.' }
  const decision = qualificationDecision(trustedEvidence, target, now)
  return { status: decision.status === 'current' ? 'measured-qualified' : 'imported-estimate', reason: decision.reason }
}

function quantity(value: unknown, name: string): string {
  if (
    typeof value !== 'string' ||
    !/^\d+$/.test(value) ||
    value.length > 78 ||
    BigInt(value) >= 2n ** 256n
  ) {
    throw new Error(`Fee profile ${name} must be an unsigned integer string within 256 bits.`)
  }
  return value
}
function entry(value: unknown): FeeProfileEntry {
  const item = record(value)
  const fields = new Set([
    'leaderTimeunitsAllocation',
    'validatorTimeunitsAllocation',
    'executionBudgetPerRound',
    'totalMessageFees',
    'rotationsPerRound'
  ])
  if (Object.keys(item).some((field) => !fields.has(field)))
    throw new Error(
      'This profile includes unsupported allocation fields. Use a compatible SDK workflow rather than dropping those fields.'
    )
  const result: FeeProfileEntry = {
    leaderTimeunitsAllocation: quantity(item.leaderTimeunitsAllocation, 'leader allocation'),
    validatorTimeunitsAllocation: quantity(
      item.validatorTimeunitsAllocation,
      'validator allocation'
    ),
    executionBudgetPerRound: quantity(item.executionBudgetPerRound, 'execution budget')
  }
  if (item.totalMessageFees !== undefined)
    result.totalMessageFees = quantity(item.totalMessageFees, 'message budget')
  if (item.rotationsPerRound !== undefined) {
    result.rotationsPerRound = quantity(item.rotationsPerRound, 'rotations')
    if (BigInt(result.rotationsPerRound) > 20n)
      throw new Error('Fee profiles support at most 20 rotations per round.')
  }
  return result
}
export function parseFeeProfile(text: string): FeeProfile {
  if (text.length > 65_536) throw new Error('Fee profiles must be smaller than 64 KiB.')
  const input = record(JSON.parse(text))
  if (input.version !== 1) throw new Error('Unsupported fee profile version.')
  const methods = record(input.methods)
  if (Object.keys(methods).length > 100)
    throw new Error('A fee profile can contain at most 100 methods.')
  return {
    version: 1,
    methods: Object.fromEntries(
      Object.entries(methods).map(([name, value]) => [name, entry(value)])
    ),
    ...(input.deploy ? { deploy: entry(input.deploy) } : {}),
    ...(typeof input.network === 'string' ? { network: input.network } : {}),
    ...(typeof input.measuredAt === 'string' ? { measuredAt: input.measuredAt } : {}),
    ...(typeof input.sourceHash === 'string' ? { sourceHash: input.sourceHash } : {}),
    ...(Number.isSafeInteger(input.chainId) && Number(input.chainId) > 0 ? { chainId: Number(input.chainId) } : {}),
    ...(typeof input.observationScope === 'string' ? { observationScope: input.observationScope.slice(0, 2000) } : {})
  }
}
export function feeEstimateOptions(
  profile: FeeProfileEntry | undefined,
  posture: FeePosture,
  networkDefaults?: unknown
): FeeEstimateOptions {
  const defaults = record(networkDefaults)
  const appealRounds = APPEAL_ROUNDS[posture]
  const rotations = BigInt(
    profile?.rotationsPerRound ??
      (Array.isArray(defaults.rotations) ? String(defaults.rotations[0] ?? '0') : '0')
  )
  const values = profile ?? {
    leaderTimeunitsAllocation: defaults.leaderTimeunitsAllocation,
    validatorTimeunitsAllocation: defaults.validatorTimeunitsAllocation,
    executionBudgetPerRound: defaults.executionBudgetPerRound,
    totalMessageFees: defaults.totalMessageFees
  }
  const options: FeeEstimateOptions = {
    appealRounds,
    rotations: Array.from({ length: Number(appealRounds) + 1 }, () => rotations)
  }
  for (const field of [
    'leaderTimeunitsAllocation',
    'validatorTimeunitsAllocation',
    'executionBudgetPerRound',
    'totalMessageFees'
  ] as const) {
    if (values[field] !== undefined) options[field] = BigInt(quantity(values[field], field))
  }
  // Network defaults can equal the VM's base execution allowance, leaving no
  // room for a simple storage write. This is explicit fallback headroom, not a
  // measured contract profile. Imported measurements keep their own allocation.
  if (!profile && options.executionBudgetPerRound !== undefined) {
    options.executionBudgetPerRound = (BigInt(options.executionBudgetPerRound) * 125n + 99n) / 100n
    if (options.executionBudgetPerRound >= 2n ** 256n)
      throw new Error('The default execution budget with headroom exceeds the supported amount.')
  }
  return options
}
export function policyFingerprint(estimate: TransactionFeeEstimate): string {
  const p = estimate.policy
  return [
    p.enabled,
    p.genPerTimeUnit,
    p.storageUnitPrice,
    p.receiptGasPrice,
    p.executionBudgetFloor,
    p.timeUnitOverlayBps ?? 0n
  ].join(':')
}

/** Exact accounting for the observed Studio v2 settlement format. Unknown
 * versions, appeal bonds, inconsistent contributions, and unsafe JSON numbers
 * stay unknown. Totals cover all contributors, excluding transferred value and
 * wallet gas; they do not attribute a refund to an individual wallet. */
export function settledFeeAmounts(data: unknown): { consumedFees?: string; refundedFees?: string } {
  const accounting = record(record(data).fee_accounting)
  if (accounting.version !== 2 || accounting.status !== 'settled') return {}
  const amount = (value: unknown): bigint | undefined => {
    if (typeof value === 'number')
      return Number.isSafeInteger(value) && value >= 0 ? BigInt(value) : undefined
    if (typeof value === 'bigint') return value >= 0n && value < 2n ** 256n ? value : undefined
    if (typeof value === 'string' && /^\d{1,78}$/.test(value)) {
      const parsed = BigInt(value)
      return parsed < 2n ** 256n ? parsed : undefined
    }
    return undefined
  }
  if (
    amount(accounting.appeal_bonds_total) !== 0n ||
    amount(accounting.appeal_bonds_payout_total) !== 0n
  )
    return {}
  const contributions = accounting.top_ups
  if (!Array.isArray(contributions) || contributions.length === 0 || contributions.length > 256)
    return {}
  let contributed = 0n
  for (const contribution of contributions) {
    const value = amount(record(contribution).amount)
    if (value === undefined) return {}
    contributed += value
    if (contributed >= 2n ** 256n) return {}
  }
  const paid = amount(accounting.paid_fee_value)
  const refunded = amount(accounting.total_refunded)
  if (paid === undefined || refunded === undefined || refunded > paid || contributed !== paid)
    return {}
  return { consumedFees: (paid - refunded).toString(), refundedFees: refunded.toString() }
}
