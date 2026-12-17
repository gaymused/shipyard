/** Pure monitoring groundwork. No provider, signature, broadcast or retry authority. */
export type SettlementIdentity = {
  routeId: string
  routeVersion: string
  providerId: string
  sourceChain: string
  destinationChain: string
  messageId: string
  sourceTransaction: string
}
export type SettlementState = {
  identity: SettlementIdentity
  sourceConfirmed: boolean
  destinationVerified: boolean
  availability: 'observed' | 'unknown'
  lastObservedAt: number
  status: 'pending' | 'source-confirmed' | 'destination-verified'
}
export type SettlementObservation = {
  identity: SettlementIdentity
  observedAt: number
  kind: 'source-confirmed' | 'destination-verified' | 'unavailable' | 'reorg'
  /** Required for destination success; provider text alone is insufficient. */
  destinationProof?: { independentlyVerified: boolean; messageId: string; destinationChain: string }
  reorgProof?: { independentlyVerified: boolean; chain: string; side: 'source' | 'destination' }
}
const fields = ['routeId', 'routeVersion', 'providerId', 'sourceChain', 'destinationChain', 'messageId', 'sourceTransaction'] as const
function valid(identity: SettlementIdentity) {
  return identity && fields.every(field => typeof identity[field] === 'string' &&
    identity[field].length > 0 && identity[field].length <= 256)
}
export function settlementReplayKey(identity: SettlementIdentity): string {
  if (!valid(identity)) throw new Error('Incomplete settlement identity.')
  return JSON.stringify(fields.map(field => identity[field]))
}
export function beginSettlement(identity: SettlementIdentity): SettlementState {
  settlementReplayKey(identity)
  return { identity: { ...identity }, sourceConfirmed: false, destinationVerified: false,
    availability: 'unknown', lastObservedAt: 0, status: 'pending' }
}
export function observeSettlement(state: SettlementState, event: SettlementObservation): SettlementState {
  if (settlementReplayKey(state.identity) !== settlementReplayKey(event.identity))
    throw new Error('Observation changed the original settlement route or message.')
  if (!Number.isSafeInteger(event.observedAt) || event.observedAt <= 0 ||
      event.observedAt <= state.lastObservedAt) throw new Error('Observation is stale or replayed.')
  if (!['unavailable', 'source-confirmed', 'destination-verified', 'reorg'].includes(event.kind))
    throw new Error('Unsupported settlement observation.')
  if (event.kind === 'reorg') {
    const proof = event.reorgProof
    if (proof?.independentlyVerified !== true ||
      !((proof.side === 'source' && proof.chain === state.identity.sourceChain) ||
        (proof.side === 'destination' && proof.chain === state.identity.destinationChain))) {
      throw new Error('Independent reorg evidence for this route is required.')
    }
    const sourceConfirmed = proof.side === 'destination' && state.sourceConfirmed
    return { ...state, identity: { ...state.identity }, sourceConfirmed, destinationVerified: false,
      availability: 'unknown', lastObservedAt: event.observedAt,
      status: sourceConfirmed ? 'source-confirmed' : 'pending' }
  }
  if (event.kind === 'destination-verified' &&
      (!state.sourceConfirmed || event.destinationProof?.independentlyVerified !== true ||
       event.destinationProof.messageId !== state.identity.messageId ||
       event.destinationProof.destinationChain !== state.identity.destinationChain))
    throw new Error('Independent destination proof and confirmed source are required.')
  const sourceConfirmed = state.sourceConfirmed || event.kind === 'source-confirmed'
  const destinationVerified = state.destinationVerified || event.kind === 'destination-verified'
  return { identity: { ...state.identity }, sourceConfirmed, destinationVerified,
    availability: event.kind === 'unavailable' ? 'unknown' : 'observed',
    lastObservedAt: event.observedAt,
    status: destinationVerified ? 'destination-verified' : sourceConfirmed ? 'source-confirmed' : 'pending' }
}
