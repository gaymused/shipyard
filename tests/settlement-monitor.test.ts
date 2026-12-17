import { expect, it } from 'vitest'
import { beginSettlement, observeSettlement, settlementReplayKey } from '@/lib/settlement/monitor'
const identity = { routeId: 'fixture', routeVersion: '1', providerId: 'test-only', sourceChain: 'source-genesis',
  destinationChain: 'destination-genesis', messageId: 'message', sourceTransaction: 'source-tx' }
it('never equates source confirmation or an outage with destination settlement', () => {
  const confirmed = observeSettlement(beginSettlement(identity), { identity, observedAt: 1, kind: 'source-confirmed' })
  expect(confirmed.status).toBe('source-confirmed')
  const outage = observeSettlement(confirmed, { identity, observedAt: 2, kind: 'unavailable' })
  expect(outage).toMatchObject({ sourceConfirmed: true, destinationVerified: false, availability: 'unknown' })
  expect(() => observeSettlement(outage, { identity, observedAt: 3, kind: 'destination-verified' })).toThrow()
  const settled = observeSettlement(outage, { identity, observedAt: 3, kind: 'destination-verified',
    destinationProof: { independentlyVerified: true, messageId: identity.messageId, destinationChain: identity.destinationChain } })
  expect(observeSettlement(settled, { identity, observedAt: 4, kind: 'unavailable' })).toMatchObject({
    destinationVerified: true, status: 'destination-verified', availability: 'unknown' })
})
it('retains original route/provider and rejects replays or foreign destination evidence', () => {
  const state = observeSettlement(beginSettlement(identity), { identity, observedAt: 1, kind: 'source-confirmed' })
  for (const field of Object.keys(identity)) {
    const changed = { ...identity, [field]: 'different' }
    expect(settlementReplayKey(changed)).not.toBe(settlementReplayKey(identity))
    expect(() => observeSettlement(state, { identity: changed, observedAt: 2, kind: 'source-confirmed' })).toThrow()
  }
  expect(() => observeSettlement(state, { identity, observedAt: 1, kind: 'source-confirmed' })).toThrow()
  expect(() => observeSettlement(state, { identity, observedAt: 2, kind: 'destination-verified',
    destinationProof: { independentlyVerified: true, messageId: 'foreign', destinationChain: identity.destinationChain } })).toThrow()
})
