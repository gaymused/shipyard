import { canInitiateOperation, type EmergencyPolicy, type GuardianDecision } from '@/lib/guardian/policy'
import { beginSettlement, observeSettlement, settlementReplayKey, type SettlementIdentity,
  type SettlementObservation, type SettlementState } from '@/lib/settlement/monitor'

export type BridgeStage = 'draft' | 'quoted' | 'validated' | 'awaiting-signature' | 'submitted' |
  'source-confirmed' | 'awaiting-settlement' | 'destination-verified' | 'completed' |
  'rejected' | 'expired' | 'failed' | 'refund-pending' | 'refunded' | 'claim-required' | 'unknown'
export interface BridgeIntent {
  id: string
  routeId: string
  routeVersion: string
  providerId: string
  sourceChain: string
  destinationChain: string
  sourceContract: string
  account: string
  recipient: string
  amount: string
  minimumOutput: string
}
export interface BridgeLifecycle {
  intent: BridgeIntent
  stage: BridgeStage
  observedAt: number
  quoteExpiresAt: number | null
  settlement: SettlementState | null
}
type BoundProof = { identity: SettlementIdentity; independentlyVerified: true; finalized: true }
export type BridgeLifecycleEvent = { intent: BridgeIntent; at: number } & (
  | { kind: 'quoted'; expiresAt: number }
  | { kind: 'validated'; decision: GuardianDecision }
  | { kind: 'awaiting-signature'; emergency: EmergencyPolicy }
  | { kind: 'submitted'; identity: SettlementIdentity }
  | { kind: 'observation'; observation: SettlementObservation }
  | { kind: 'awaiting-settlement' }
  | { kind: 'completed'; proof: BoundProof }
  | { kind: 'rejected' | 'expired' | 'unknown' }
  | { kind: 'failed' | 'refund-pending' | 'claim-required'; proof: BoundProof }
  | { kind: 'refunded'; proof: BoundProof & { recipient: string; amount: string } }
)
const fields = ['id', 'routeId', 'routeVersion', 'providerId', 'sourceChain', 'destinationChain',
  'sourceContract', 'account', 'recipient', 'amount', 'minimumOutput'] as const
const tuple = (intent: BridgeIntent) => JSON.stringify(fields.map(field => intent[field]))
const quantity = (value: string) => typeof value === 'string' && /^[1-9][0-9]{0,77}$/.test(value) && BigInt(value) < 2n ** 256n
function chain(value: string) {
  const matched = /^eip155:([1-9][0-9]*):0x[0-9a-f]{64}$/.exec(value)
  if (!matched || /:0x0{64}$/.test(value) || ![4221, 61999, 61997, 61127, 11155111, 84532, 421614, 97].includes(Number(matched[1])))
    throw Error('Unsupported bridge chain identity.')
  return Number(matched[1])
}
const address = (value: string) => /^0x[0-9a-f]{40}$/i.test(value) && !/^0x0{40}$/i.test(value)

/** Pure local trusted-coordinator model. Existing GenLayer transaction storage
 * remains unchanged. Events are not public proof objects or signing authority;
 * protocol adapters must verify facts before supplying them. */
export function beginBridgeLifecycle(intent: BridgeIntent): BridgeLifecycle {
  if (!fields.every(key => typeof intent[key] === 'string' && intent[key].length > 0 && intent[key].length <= 256) ||
      !address(intent.account) || !address(intent.recipient) || !address(intent.sourceContract) || !quantity(intent.amount) || !quantity(intent.minimumOutput))
    throw Error('Invalid bridge intent.')
  if (chain(intent.sourceChain) === chain(intent.destinationChain))
    throw Error('Bridge transfers require different chains.')
  return { intent: structuredClone(intent), stage: 'draft', observedAt: 0, quoteExpiresAt: null, settlement: null }
}
function sameReference(state: BridgeLifecycle, identity: SettlementIdentity) {
  const i = state.intent
  if (identity.routeId !== i.routeId || identity.routeVersion !== i.routeVersion || identity.providerId !== i.providerId ||
      identity.sourceChain !== i.sourceChain || identity.destinationChain !== i.destinationChain ||
      !/^0x[0-9a-f]{64}$/i.test(identity.sourceTransaction) || !/^0x[0-9a-f]{64}$/i.test(identity.messageId) ||
      /^0x0{64}$/i.test(identity.sourceTransaction) || /^0x0{64}$/i.test(identity.messageId))
    throw Error('Foreign bridge reference.')
  if (state.settlement && settlementReplayKey(state.settlement.identity) !== settlementReplayKey(identity))
    throw Error('Original bridge reference changed.')
}
export function advanceBridgeLifecycle(state: BridgeLifecycle, event: BridgeLifecycleEvent): BridgeLifecycle {
  if (tuple(state.intent) !== tuple(event.intent) || !Number.isSafeInteger(event.at) || event.at <= state.observedAt)
    throw Error('Stale or foreign bridge event.')
  const next = structuredClone(state)
  next.observedAt = event.at
  const requireStage = (...stages: BridgeStage[]) => {
    if (!stages.includes(state.stage)) throw Error('Invalid bridge transition.')
  }
  const proof = (value: BoundProof) => {
    if (!state.settlement || value.independentlyVerified !== true || value.finalized !== true) throw Error('Verified finality required.')
    sameReference(state, value.identity)
  }
  switch (event.kind) {
    case 'quoted':
      requireStage('draft')
      if (!Number.isSafeInteger(event.expiresAt) || event.expiresAt <= event.at || event.expiresAt - event.at > 300000)
        throw Error('Invalid quote expiry.')
      next.quoteExpiresAt = event.expiresAt; next.stage = 'quoted'; break
    case 'validated':
      requireStage('quoted')
      if (event.decision.allowed !== true || !Number.isSafeInteger(event.decision.checkedAt) ||
          event.decision.checkedAt > event.at || event.at - event.decision.checkedAt > 1000 ||
          !state.quoteExpiresAt || event.at >= state.quoteExpiresAt) throw Error('Fresh Guardian review required.')
      next.stage = 'validated'; break
    case 'awaiting-signature': {
      requireStage('validated')
      const i = state.intent
      if (!state.quoteExpiresAt || event.at >= state.quoteExpiresAt || !canInitiateOperation({ kind: 'transaction',
        routeId: i.routeId, providerId: i.providerId, chainIds: [chain(i.sourceChain), chain(i.destinationChain)],
        contracts: [{ chainId: chain(i.sourceChain), address: i.sourceContract }] }, event.emergency)) throw Error('Initiation unavailable.')
      next.stage = 'awaiting-signature'; break
    }
    case 'submitted':
      requireStage('awaiting-signature')
      // Persist what actually happened even if a quote expired during an external
      // wallet interaction. This event never initiates or authorizes a transfer.
      if (state.settlement) throw Error('Original submission already recorded.')
      sameReference(state, event.identity)
      next.settlement = beginSettlement(event.identity); next.stage = 'submitted'; break
    case 'observation': {
      if (!state.settlement || event.observation.observedAt !== event.at) throw Error('Submission observation required.')
      if (state.stage === 'refunded' && event.observation.kind !== 'reorg' && event.observation.kind !== 'unavailable')
        throw Error('Refunded transfer requires explicit reorg reconciliation.')
      const settlement = observeSettlement(state.settlement, event.observation)
      next.settlement = settlement
      next.stage = state.stage === 'refunded' && event.observation.kind === 'unavailable' ? 'refunded'
        : event.observation.kind === 'unavailable' || event.observation.kind === 'reorg' ? 'unknown'
        : settlement.destinationVerified ? 'destination-verified' : 'source-confirmed'
      break
    }
    case 'awaiting-settlement': requireStage('source-confirmed'); next.stage = 'awaiting-settlement'; break
    case 'completed':
      requireStage('destination-verified'); proof(event.proof)
      if (!state.settlement?.sourceConfirmed || !state.settlement.destinationVerified || state.settlement.availability !== 'observed')
        throw Error('Verified source and destination required.')
      next.stage = 'completed'; break
    case 'failed': case 'refund-pending': case 'claim-required':
      proof(event.proof)
      if (state.stage === 'completed' || state.stage === 'refunded' || state.settlement?.destinationVerified)
        throw Error('Cannot replace verified settlement with recovery claim.')
      next.stage = event.kind; break
    case 'refunded':
      requireStage('refund-pending'); proof(event.proof)
      if (event.proof.recipient.toLowerCase() !== state.intent.account.toLowerCase() || event.proof.amount !== state.intent.amount)
        throw Error('Refund recipient or amount mismatch.')
      next.stage = 'refunded'; break
    case 'unknown':
      if (!state.settlement) throw Error('Original submission required.')
      next.settlement = observeSettlement(state.settlement, { identity: state.settlement.identity, observedAt: event.at, kind: 'unavailable' })
      next.stage = state.stage === 'refunded' ? 'refunded' : 'unknown'; break
    case 'rejected': case 'expired':
      requireStage('draft', 'quoted', 'validated', 'awaiting-signature')
      if (event.kind === 'expired' && (!state.quoteExpiresAt || event.at < state.quoteExpiresAt)) throw Error('Quote has not expired.')
      next.stage = event.kind; break
    default: throw Error('Unsupported bridge transition.')
  }
  return next
}
