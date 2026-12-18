import { keccak256 } from 'viem'
import { describe, expect, it } from 'vitest'
import { canInitiateOperation, canRequestRouteQuote, evaluateTransaction, type EmergencyPolicy, type EmergencyOperation } from '@/lib/guardian/policy'

const target = `0x${'a'.repeat(40)}`
const clear = (): EmergencyPolicy => ({ disableAll: false, disabledRoutes: [], disabledChains: [], disabledProviders: [],
  disabledContracts: [], disableManagedClaims: false, disableNewMessages: false })
const operation = (): EmergencyOperation => ({ kind: 'transaction', routeId: 'r', providerId: 'p', chainIds: [4221, 84532],
  contracts: [{ chainId: 4221, address: target }] })

describe('Guardian scoped emergency initiation controls', () => {
  it('halts each scope and permits only explicit recovery of the policy', () => {
    const scopes: Partial<EmergencyPolicy>[] = [{ disableAll: true }, { disabledRoutes: ['r'] },
      { disabledChains: [84532] }, { disabledProviders: ['p'] }, { disabledContracts: [{ chainId: 4221, address: target.toUpperCase().replace('0X', '0x') }] }]
    for (const scope of scopes) {
      const policy = { ...clear(), ...scope }
      expect(canInitiateOperation(operation(), policy)).toBe(false)
      expect(canInitiateOperation(operation(), clear())).toBe(true)
      expect(canInitiateOperation(operation(), policy)).toBe(false)
    }
  })
  it('does not let missing identities bypass a scoped pause', () => {
    expect(canInitiateOperation({ ...operation(), providerId: undefined }, { ...clear(), disabledProviders: ['p'] })).toBe(false)
    expect(canInitiateOperation({ ...operation(), routeId: undefined }, { ...clear(), disabledRoutes: ['r'] })).toBe(false)
    expect(canInitiateOperation({ ...operation(), contracts: [] }, { ...clear(), disabledContracts: [{ chainId: 4221, address: target }] })).toBe(false)
  })
  it('binds contract restrictions to chain and normalizes address case', () => {
    expect(canInitiateOperation(operation(), { ...clear(), disabledContracts: [{ chainId: 84532, address: target }] })).toBe(true)
    expect(canInitiateOperation(operation(), { ...clear(), disabledContracts: [{ chainId: 4221, address: target }] })).toBe(false)
  })
  it('requires explicit policy for new claims and messages and never permits mainnet', () => {
    const legacy = { disableAll: false, disabledRoutes: [], disabledChains: [] }
    for (const kind of ['managed-claim', 'new-message'] as const) {
      expect(canInitiateOperation({ ...operation(), kind }, legacy)).toBe(false)
      expect(canInitiateOperation({ ...operation(), kind }, clear())).toBe(true)
      expect(canInitiateOperation({ ...operation(), kind }, { ...clear(), disableManagedClaims: true, disableNewMessages: true })).toBe(false)
    }
    expect(canInitiateOperation({ ...operation(), chainIds: [42424242] }, clear())).toBe(false)
    expect(canInitiateOperation({ ...operation(), kind: 'recover' } as never, clear())).toBe(false)
  })
  it('denies malformed runtime policy and operation inputs', () => {
    for (const patch of [{ disabledProviders: null }, { disabledProviders: [''] }, { disabledContracts: [{}] },
      { disabledChains: [-1] }, { disableManagedClaims: 'false' }, { disableNewMessages: 0 }]) {
      expect(canInitiateOperation(operation(), { ...clear(), ...patch } as never)).toBe(false)
    }
    for (const patch of [{ chainIds: [] }, { chainIds: null }, { contracts: null }, { contracts: [{ chainId: 1, address: target }] }]) {
      expect(canInitiateOperation({ ...operation(), ...patch } as never, clear())).toBe(false)
    }
  })
  it('enforces provider and contract pauses in quote and transaction admission', () => {
    const route = { id: 'r', version: '1', enabled: true, providerId: 'p', target,
      runtimeHash: `0x${'3'.repeat(64)}`, implementationHash: null, upgradeAuthority: 'fixture', selectors: ['0x12345678'], maxValue: '10', maxFee: '1',
      source: { chainId: 4221, genesisHash: `0x${'1'.repeat(64)}` }, destination: { chainId: 84532, genesisHash: `0x${'2'.repeat(64)}` } }
    for (const scope of [{ disabledProviders: ['p'] }, { disabledContracts: [{ chainId: 4221, address: target }] }]) {
      const emergency = { ...clear(), ...scope }
      expect(canRequestRouteQuote(route as never, emergency)).toBe(false)
      const input = { route, emergency, now: 10000, expectedAccount: target, expectedRecipient: target, expectedAmount: '1',
        transaction: { chainId: 4221, from: target, to: target, data: '0x12345678', value: '1' },
        quote: { id: 'q', evidenceId: 'e', routeId: 'r', routeVersion: '1', account: target, recipient: target,
          amount: '1', minimumOutput: '1', fee: '1', value: '1', expiresAt: 11000, calldataHash: keccak256('0x12345678') },
        evidence: { id: 'e', target, routeId: 'r', routeVersion: '1', observedAt: 9000, expiresAt: 11000,
          source: route.source, destination: route.destination, sourceBlockHash: `0x${'4'.repeat(64)}`,
          targetRuntimeHash: route.runtimeHash, implementationHash: null, upgradeAuthority: 'fixture', independentReview: 'fixture-only' } }
      expect(evaluateTransaction({ ...input, emergency: clear() }).allowed).toBe(true)
      expect(evaluateTransaction(input).reasons).toContain('emergency-disabled')
    }
  })
})
