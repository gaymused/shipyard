import { expect, it } from 'vitest'
import { keccak256 } from 'viem'
import { evaluateTransaction, type EmergencyPolicy, QUALIFIED_EXECUTION_ROUTES } from '@/lib/guardian/policy'
import { beginSettlement, observeSettlement } from '@/lib/settlement/monitor'

it('drills disablement, continuing observation, verified reorg and explicit recovery without resubmission', () => {
  const h = (character: string) => `0x${character.repeat(64)}`
  const account = `0x${'1'.repeat(40)}`, target = `0x${'2'.repeat(40)}`
  const source = { chainId: 4221, genesisHash: h('a') }, destination = { chainId: 84532, genesisHash: h('b') }
  const route = { id: 'synthetic-incident-fixture', version: '1', enabled: true, source, destination, target,
    runtimeHash: h('c'), implementationHash: null, upgradeAuthority: 'fixture-only', selectors: ['0x12345678'], maxValue: '10', maxFee: '2' }
  const evidence = { id: 'fixture-proof', routeId: route.id, routeVersion: route.version, target, observedAt: 1, expiresAt: 10000,
    source, destination, sourceBlockHash: h('d'), targetRuntimeHash: h('c'), implementationHash: null,
    upgradeAuthority: 'fixture-only', independentReview: 'synthetic-test-only' }
  const quote = { id: 'fixture-quote', evidenceId: evidence.id, routeId: route.id, routeVersion: route.version,
    account, recipient: account, amount: '10', minimumOutput: '9', fee: '1', value: '10', expiresAt: 10000,
    calldataHash: keccak256('0x12345678') }
  let emergency: EmergencyPolicy = { disableAll: false, disabledChains: [], disabledRoutes: [] }
  const review = () => evaluateTransaction({ route, evidence, quote,
    transaction: { chainId: 4221, from: account, to: target, data: '0x12345678', value: '10' },
    expectedAccount: account, expectedRecipient: account, expectedAmount: '10', emergency, now: 1000 })
  expect(QUALIFIED_EXECUTION_ROUTES).toEqual([])
  expect(review().allowed).toBe(true)
  const identity = { routeId: route.id, routeVersion: '1', providerId: 'fixture-only', sourceChain: 'source-genesis',
    destinationChain: 'destination-genesis', messageId: 'fixture-message', sourceTransaction: 'fixture-tx' }
  let state = observeSettlement(beginSettlement(identity), { identity, observedAt: 1, kind: 'source-confirmed' })
  emergency = { disableAll: true, disabledChains: [], disabledRoutes: [] }
  expect(review().allowed).toBe(false)
  // Observation remains available when new initiation is disabled.
  state = observeSettlement(state, { identity, observedAt: 2, kind: 'unavailable' })
  expect(state).toMatchObject({ sourceConfirmed: true, destinationVerified: false, availability: 'unknown' })
  state = observeSettlement(state, { identity, observedAt: 3, kind: 'reorg',
    reorgProof: { independentlyVerified: true, chain: identity.sourceChain, side: 'source' } })
  expect(state).toMatchObject({ status: 'pending', sourceConfirmed: false, destinationVerified: false })
  const preserved = structuredClone(state)
  expect(() => observeSettlement(state, { identity, observedAt: 2, kind: 'source-confirmed' })).toThrow('stale')
  expect(state).toEqual(preserved)
  expect(() => observeSettlement(state, { identity: { ...identity, providerId: 'replacement' }, observedAt: 4, kind: 'source-confirmed' })).toThrow('original')
  expect(() => observeSettlement(state, { identity, observedAt: 4, kind: 'destination-verified', destinationProof: {
    independentlyVerified: true, messageId: identity.messageId, destinationChain: identity.destinationChain } })).toThrow('confirmed source')
  // Recovery observes the original transaction; it never signs or submits another one.
  state = observeSettlement(state, { identity, observedAt: 4, kind: 'source-confirmed' })
  state = observeSettlement(state, { identity, observedAt: 5, kind: 'destination-verified', destinationProof: {
    independentlyVerified: true, messageId: identity.messageId, destinationChain: identity.destinationChain } })
  expect(state.status).toBe('destination-verified')
  expect(state.identity).toEqual(identity)
  expect(review().allowed).toBe(false)
  emergency = { disableAll: false, disabledChains: [], disabledRoutes: [] }
  quote.expiresAt = 1000
  expect(review().allowed).toBe(false)
})
