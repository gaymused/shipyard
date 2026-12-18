import { expect, it } from 'vitest'
import { beginBridgeLifecycle, advanceBridgeLifecycle, type BridgeLifecycleEvent } from '@/lib/bridge/lifecycle'
const h = (value: string) => `0x${value.repeat(64)}`
const intent = { id: 'local-only', routeId: 'fixture', routeVersion: '1', providerId: 'fixture',
  sourceChain: `eip155:4221:${h('a')}`, destinationChain: `eip155:84532:${h('b')}`,
  sourceContract: `0x${'1'.repeat(40)}`, account: `0x${'3'.repeat(40)}`, recipient: `0x${'2'.repeat(40)}`, amount: '10', minimumOutput: '9' }
const identity = { ...intent, sourceTransaction: h('c'), messageId: h('d') }
const emergency = { disableAll: false, disabledChains: [], disabledRoutes: [] }
const proof = { identity, independentlyVerified: true as const, finalized: true as const }
function setup() {
  let state = beginBridgeLifecycle(intent)
  const apply = (event: Omit<BridgeLifecycleEvent, 'intent' | 'at'> & Record<string, unknown>) => {
    state = advanceBridgeLifecycle(state, { intent, at: state.observedAt + 1, ...event } as BridgeLifecycleEvent)
    return state
  }
  const submit = () => {
    apply({ kind: 'quoted', expiresAt: 100 })
    apply({ kind: 'validated', decision: { allowed: true, checkedAt: 2 } })
    apply({ kind: 'awaiting-signature', emergency })
    apply({ kind: 'submitted', identity })
  }
  const observe = (kind: 'source-confirmed' | 'destination-verified' | 'reorg') => apply({ kind: 'observation', observation: {
    identity, observedAt: state.observedAt + 1, kind,
    destinationProof: { independentlyVerified: true, messageId: identity.messageId, destinationChain: identity.destinationChain },
    reorgProof: { independentlyVerified: true, chain: identity.sourceChain, side: 'source' } } })
  return { apply, submit, observe, state: () => state }
}
it('requires source, destination and verified finality; a source receipt never completes', () => {
  const f = setup(); f.submit()
  expect(f.state().stage).toBe('submitted')
  expect(() => f.apply({ kind: 'completed', proof })).toThrow()
  f.observe('source-confirmed'); f.apply({ kind: 'awaiting-settlement' })
  expect(() => f.apply({ kind: 'completed', proof })).toThrow()
  f.observe('destination-verified')
  expect(() => f.apply({ kind: 'completed', proof: { ...proof, finalized: false } })).toThrow()
  expect(f.apply({ kind: 'completed', proof }).stage).toBe('completed')
  expect(f.observe('reorg')).toMatchObject({ stage: 'unknown', settlement: { sourceConfirmed: false, destinationVerified: false } })
  expect(f.state().settlement?.identity.sourceTransaction).toBe(identity.sourceTransaction)
})
it('retains original identity during unknown outcomes and never permits a fresh send', () => {
  const f = setup(); f.submit(); f.apply({ kind: 'unknown' })
  expect(() => f.apply({ kind: 'submitted', identity: { ...identity, sourceTransaction: h('e') } })).toThrow()
  expect(() => f.apply({ kind: 'quoted', expiresAt: 100 })).toThrow()
  expect(() => f.apply({ kind: 'failed', proof: { ...proof, identity: { ...identity, providerId: 'foreign' } } })).toThrow()
  expect(() => f.apply({ kind: 'awaiting-signature', emergency })).toThrow()
  expect(f.observe('source-confirmed').stage).toBe('source-confirmed')
})
it('retains a delayed bridge without accepting an unfinalized source failure', () => {
  const f = setup()
  f.submit()
  expect(() => f.apply({ kind: 'failed', proof: { ...proof, finalized: false } })).toThrow('Verified finality required.')
  expect(f.state().stage).toBe('submitted')
  f.observe('source-confirmed')
  expect(f.apply({ kind: 'awaiting-settlement', at: 1_000_000 }).stage).toBe('awaiting-settlement')
  expect(() => f.apply({ kind: 'completed', proof })).toThrow()
  expect(f.state().settlement?.identity.sourceTransaction).toBe(identity.sourceTransaction)
  expect(() => f.apply({ kind: 'submitted', identity })).toThrow()
})
it('enforces emergency initiation and expiry while pending recovery needs no initiation grant', () => {
  const f = setup()
  f.apply({ kind: 'quoted', expiresAt: 100 }); f.apply({ kind: 'validated', decision: { allowed: true, checkedAt: 2 } })
  expect(() => f.apply({ kind: 'awaiting-signature', emergency: { ...emergency, disableAll: true } })).toThrow()
  expect(() => advanceBridgeLifecycle(f.state(), { intent, at: 100, kind: 'awaiting-signature', emergency })).toThrow()
  expect(advanceBridgeLifecycle(f.state(), { intent, at: 100, kind: 'expired' }).stage).toBe('expired')
  const pending = setup(); pending.submit()
  expect(pending.apply({ kind: 'failed', proof }).stage).toBe('failed')
  expect(pending.apply({ kind: 'claim-required', proof }).stage).toBe('claim-required')
  pending.apply({ kind: 'refund-pending', proof })
  expect(() => pending.apply({ kind: 'refunded', proof: { ...proof, recipient: intent.recipient, amount: '9' } })).toThrow()
  expect(pending.apply({ kind: 'refunded', proof: { ...proof, recipient: intent.account, amount: '10' } }).stage).toBe('refunded')
  expect(() => pending.observe('destination-verified')).toThrow()
  expect(pending.apply({ kind: 'unknown' }).stage).toBe('refunded')
  expect(pending.apply({ kind: 'observation', observation: {
    identity, observedAt: pending.state().observedAt + 1, kind: 'unavailable' } }).stage).toBe('refunded')
  expect(() => pending.observe('source-confirmed')).toThrow()
  expect(() => pending.observe('destination-verified')).toThrow()
  expect(pending.observe('reorg').stage).toBe('unknown')
  expect(pending.observe('source-confirmed').stage).toBe('source-confirmed')
})
it('rejects invalid amounts, Mainnet, foreign intents, stale events and unsupported transitions', () => {
  for (const amount of ['0', '-1', '1.1', '01', (2n ** 256n).toString()]) expect(() => beginBridgeLifecycle({ ...intent, amount })).toThrow()
  expect(() => beginBridgeLifecycle({ ...intent, sourceChain: `eip155:42424242:${h('a')}` })).toThrow()
  expect(() => beginBridgeLifecycle({ ...intent, destinationChain: `eip155:4221:${h('b')}` })).toThrow('different chains')
  const initial = beginBridgeLifecycle(intent)
  expect(() => advanceBridgeLifecycle(initial, { intent: { ...intent, recipient: intent.sourceContract }, at: 1, kind: 'rejected' })).toThrow()
  expect(() => advanceBridgeLifecycle(initial, { intent, at: 0, kind: 'rejected' })).toThrow()
  expect(() => advanceBridgeLifecycle(initial, { intent, at: 1, kind: 'submitted', identity })).toThrow()
  expect(advanceBridgeLifecycle(initial, { intent, at: 1, kind: 'rejected' }).stage).toBe('rejected')
})
it.each(['sourceTransaction', 'messageId'] as const)('rejects a zero %s before recording a submission', field => {
  const f = setup()
  f.apply({ kind: 'quoted', expiresAt: 100 })
  f.apply({ kind: 'validated', decision: { allowed: true, checkedAt: 2 } })
  f.apply({ kind: 'awaiting-signature', emergency })
  expect(() => f.apply({ kind: 'submitted', identity: { ...identity, [field]: h('0') } })).toThrow('Foreign bridge reference')
  expect(f.state().settlement).toBeNull()
})
