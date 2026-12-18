import 'server-only'
import { keccak256, toHex } from 'viem'
import { beginSettlement, observeSettlement, settlementReplayKey, type SettlementIdentity,
  type SettlementObservation, type SettlementState } from './monitor'

export interface SettlementRedis {
  get(key: string): Promise<unknown>
  eval(script: string, keys: string[], args: string[]): Promise<unknown>
}

/** No expiration or deletion: an ambiguous write must be reconciled by reading
 * this original identity, never by constructing another transfer. Persistence,
 * non-eviction and backup integrity require separate operator qualification. */
export const COMPARE_SETTLEMENT_JOURNAL = `
local old = redis.call('GET', KEYS[1])
if (old or '') ~= ARGV[1] then return 'conflict' end
redis.call('SET', KEYS[1], ARGV[2])
return 'stored'
`
type Journal = { version: 1; identity: SettlementIdentity; observations: SettlementObservation[] }
// Canonical records are at most 16KiB; 256 records and identity overhead
// cannot exhaust this envelope before the observation-count circuit breaker.
const maximumBytes = 8 * 1024 * 1024
const maximumObservations = 256
function canonicalEvent(input: SettlementObservation): SettlementObservation {
  const identity = Object.fromEntries(['routeId', 'routeVersion', 'providerId', 'sourceChain',
    'destinationChain', 'messageId', 'sourceTransaction'].map(key =>
    [key, input.identity[key as keyof SettlementIdentity]])) as SettlementIdentity
  settlementReplayKey(identity)
  const event: SettlementObservation = { identity, observedAt: input.observedAt, kind: input.kind }
  if (input.destinationProof) event.destinationProof = {
    independentlyVerified: input.destinationProof.independentlyVerified,
    messageId: input.destinationProof.messageId, destinationChain: input.destinationProof.destinationChain }
  if (input.reorgProof) event.reorgProof = { independentlyVerified: input.reorgProof.independentlyVerified,
    side: input.reorgProof.side, chain: input.reorgProof.chain }
  if (new TextEncoder().encode(JSON.stringify(event)).length > 16384)
    throw new Error('Settlement observation exceeds storage bound.')
  return event
}
function boundedState(state: SettlementState, count: number): SettlementState {
  // At capacity, further reorg observations cannot be persisted. A historical
  // success must not remain a current verification claim in that condition.
  return count >= maximumObservations ? { ...state, sourceConfirmed: false,
    destinationVerified: false, availability: 'unknown', status: 'pending' } : state
}
const storageKey = (identity: SettlementIdentity) =>
  `shipyard:settlement:journal:v1:${keccak256(toHex(settlementReplayKey(identity)))}`

function decode(raw: unknown, identity: SettlementIdentity): { journal: Journal; state: SettlementState } {
  const empty: Journal = { version: 1, identity: { ...identity }, observations: [] }
  if (raw === null) return { journal: empty, state: beginSettlement(identity) }
  if (typeof raw !== 'string' || new TextEncoder().encode(raw).length > maximumBytes)
    throw new Error('Settlement history unavailable.')
  const journal = JSON.parse(raw) as Journal
  if (journal.version !== 1 || settlementReplayKey(journal.identity) !== settlementReplayKey(identity) ||
      !Array.isArray(journal.observations) || journal.observations.length > maximumObservations)
    throw new Error('Invalid settlement history.')
  journal.observations = journal.observations.map(canonicalEvent)
  const state = journal.observations.reduce(observeSettlement, beginSettlement(identity))
  return { journal: { version: 1, identity: { ...identity }, observations: journal.observations }, state }
}

/** Trusted observers supply verified protocol observations. This journal persists
 * them atomically; it is not a public proof verifier or a transaction executor. */
export function settlementJournal(redis: SettlementRedis) {
  return {
    async read(identity: SettlementIdentity): Promise<SettlementState> {
      const original = structuredClone(identity)
      const { journal, state } = decode(await redis.get(storageKey(original)), original)
      return boundedState(state, journal.observations.length)
    },
    async append(observation: SettlementObservation): Promise<SettlementState> {
      // Snapshot before asynchronous storage access to prevent caller mutation.
      const event = canonicalEvent(structuredClone(observation))
      const key = storageKey(event.identity)
      for (let attempt = 0; attempt < 4; attempt++) {
        const raw = await redis.get(key)
        const { journal, state } = decode(raw, event.identity)
        const previous = journal.observations.find(item => item.observedAt === event.observedAt)
        if (previous) {
          if (JSON.stringify(previous) !== JSON.stringify(event)) throw new Error('Conflicting settlement observation.')
          return boundedState(state, journal.observations.length)
        }
        const next = observeSettlement(state, event)
        if (journal.observations.length >= maximumObservations) throw new Error('Settlement history limit reached.')
        const serialized = JSON.stringify({ ...journal, observations: [...journal.observations, event] })
        if (new TextEncoder().encode(serialized).length > maximumBytes) throw new Error('Settlement history limit reached.')
        const result = await redis.eval(COMPARE_SETTLEMENT_JOURNAL, [key], [raw === null ? '' : raw as string, serialized])
        if (result === 'stored') return boundedState(next, journal.observations.length + 1)
        if (result !== 'conflict') throw new Error('Settlement persistence outcome unknown. Read the original identity.')
      }
      throw new Error('Concurrent settlement update. Read the original identity.')
    },
  }
}

/** Monitoring remains available during emergency disable. Never suggests a
 * resend, refund signature or claim without protocol-specific qualification. */
export function settlementRecovery(state: SettlementState) {
  const identity = { ...state.identity }
  settlementReplayKey(identity)
  return {
    identity,
    action: state.availability === 'unknown' ? 'reconcile-original-reference' as const
      : state.destinationVerified ? 'monitor-finality' as const
      : state.sourceConfirmed ? 'verify-destination' as const : 'verify-source' as const,
    signingPermitted: false as const,
    automaticRetryPermitted: false as const,
  }
}
