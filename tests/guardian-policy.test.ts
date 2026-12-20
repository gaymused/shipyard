import { describe, expect, it } from 'vitest'
import { keccak256 } from 'viem'
import { canRequestQuoteWithEvidence, evaluateTransaction, QUALIFIED_EXECUTION_ROUTES, type RoutePolicy, type RouteEvidence, type ReviewedQuote } from '@/lib/guardian/policy'

const h = (digit: string) => `0x${digit.repeat(64)}`
const account = `0x${'1'.repeat(40)}`, target = `0x${'2'.repeat(40)}`, recipient = `0x${'3'.repeat(40)}`
const source = { chainId: 4221, genesisHash: h('a') }, destination = { chainId: 84532, genesisHash: h('b') }
const now = 10_000
function fixture() {
  const route: RoutePolicy = { id: 'isolated-fixture', version: '1', enabled: true, source, destination, target,
    runtimeHash: h('c'), implementationHash: h('d'), upgradeAuthority: 'reviewed-test-authority', selectors: ['0x12345678'], maxValue: '100', maxFee: '5' }
  const evidence: RouteEvidence = { id: 'synthetic-case-only', target, routeId: route.id, routeVersion: route.version, observedAt: 1000, expiresAt: now + 1000, source, destination,
    sourceBlockHash: h('e'), targetRuntimeHash: h('c'), implementationHash: h('d'), upgradeAuthority: route.upgradeAuthority, independentReview: 'test-only' }
  const quote: ReviewedQuote = { id: 'q', evidenceId: evidence.id, routeId: route.id, routeVersion: route.version, account, recipient, amount: '10',
    minimumOutput: '9', fee: '1', value: '10', expiresAt: now + 1000, calldataHash: keccak256('0x12345678') }
  return { route, evidence, quote, transaction: { chainId: 4221, from: account, to: target, data: '0x12345678', value: '10' },
    expectedAccount: account, expectedRecipient: recipient, expectedAmount: '10', emergency: { disableAll: false, disabledRoutes: [] as string[], disabledChains: [] as number[] }, now }
}
describe('Guardian unsigned transaction policy', () => {
  it('requires the independently reviewed Hyperlane authority commitment before quotes or transactions', () => {
    const f = fixture()
    f.route.providerId = 'hyperlane'
    const canQuote = () => canRequestQuoteWithEvidence(f.route, f.evidence, f.emergency, now)
    expect(canQuote()).toBe(false)
    expect(evaluateTransaction(f).reasons).toContain('authority-configuration-unverified-or-changed')
    f.route.authorityConfigurationHash = h('4')
    for (const value of [undefined, h('0'), h('5')]) {
      f.evidence.authorityConfigurationHash = value
      expect(canQuote()).toBe(false)
      expect(evaluateTransaction(f).allowed).toBe(false)
    }
    f.evidence.authorityConfigurationHash = h('4')
    expect(canQuote()).toBe(true)
    expect(evaluateTransaction(f).allowed).toBe(true)
  })
  it('denies malformed runtime input without throwing', () => {
    for (const patch of [{ emergency: undefined }, { emergency: {} },
      { route: { ...fixture().route, source: null } },
      { route: { ...fixture().route, selectors: null } },
      { quote: null }, { transaction: null }]) {
      expect(evaluateTransaction({ ...fixture(), ...patch } as unknown as Parameters<typeof evaluateTransaction>[0]).allowed).toBe(false)
    }
  })
  it('binds evidence to target, route version and quote review', () => {
    for (const patch of [{ target: recipient }, { routeId: 'another' }, { routeVersion: 'changed' }, { id: 'new-evidence' }]) {
      const f = fixture(); Object.assign(f.evidence, patch)
      expect(evaluateTransaction(f).allowed).toBe(false)
    }
  })
  it('has no operational routes and permits only fully bound synthetic test evidence', () => {
    expect(QUALIFIED_EXECUTION_ROUTES).toEqual([])
    expect(evaluateTransaction(fixture()).allowed).toBe(true)
    expect(evaluateTransaction({ ...fixture(), route: undefined }).reasons).toContain('route-unavailable')
  })
  it('rejects mainnet regardless of a provider declaring the route enabled', () => {
    for (const id of [42424242, 1, 8453, 42161]) {
      const f = fixture(); f.route.destination = { ...destination, chainId: id }; f.evidence.destination = f.route.destination
      expect(evaluateTransaction(f).reasons).toContain('execution-network-prohibited')
    }
  })
  it('rejects account changes, excessive approvals and calldata substitution', () => {
    const f = fixture(); f.transaction.from = recipient
    expect(evaluateTransaction(f).allowed).toBe(false)
    f.transaction.from = account; f.transaction.data = '0x095ea7b3'
    expect(evaluateTransaction(f).reasons).toContain('selector-or-calldata-prohibited')
    f.transaction.data = '0x1234567800'
    expect(evaluateTransaction(f).reasons).toContain('calldata-changed')
  })
  it('rejects stale or changed evidence and quotes without converting unknowns to safe', () => {
    const f = fixture(); f.evidence.expiresAt = now
    expect(evaluateTransaction(f).reasons).toContain('stale-evidence')
    f.evidence.expiresAt = now + 1000; f.evidence.implementationHash = h('f')
    expect(evaluateTransaction(f).reasons).toContain('implementation-or-authority-changed')
    f.quote.expiresAt = now; f.quote.amount = '9007199254740993'
    expect(evaluateTransaction(f).allowed).toBe(false)
    expect(evaluateTransaction({ ...f, evidence: undefined }).reasons).toContain('missing-evidence')
  })
  it('keeps emergency controls effective after a quote is prepared', () => {
    for (const emergency of [{ disableAll: true, disabledRoutes: [], disabledChains: [] },
      { disableAll: false, disabledRoutes: ['isolated-fixture'], disabledChains: [] },
      { disableAll: false, disabledRoutes: [], disabledChains: [4221] },
      { disableAll: false, disabledRoutes: [], disabledChains: [84532] }]) {
      const decision = evaluateTransaction({ ...fixture(), emergency })
      expect(decision.allowed).toBe(false)
      expect(decision.reasons).toContain('emergency-disabled')
    }
  })
  it('enforces the reviewed fee and transaction value limits independently', () => {
    const f = fixture()
    f.quote.fee = f.route.maxFee
    f.quote.value = f.transaction.value = f.route.maxValue
    expect(evaluateTransaction(f).allowed).toBe(true)

    f.quote.fee = (BigInt(f.route.maxFee) + 1n).toString()
    expect(evaluateTransaction(f)).toMatchObject({ allowed: false, reasons: ['fee-or-value-bound'] })

    f.quote.fee = f.route.maxFee
    f.quote.value = f.transaction.value = (BigInt(f.route.maxValue) + 1n).toString()
    expect(evaluateTransaction(f)).toMatchObject({ allowed: false, reasons: ['fee-or-value-bound'] })

    f.quote.value = f.route.maxValue
    expect(evaluateTransaction(f)).toMatchObject({ allowed: false, reasons: ['transaction-binding-mismatch'] })
  })
  it('rejects a quote beyond the five-minute review window or at its expiry', () => {
    const f = fixture()
    f.quote.expiresAt = now + 5 * 60_000
    expect(evaluateTransaction(f).allowed).toBe(true)

    for (const expiresAt of [now, now + 5 * 60_000 + 1]) {
      f.quote.expiresAt = expiresAt
      expect(evaluateTransaction(f)).toMatchObject({ allowed: false, reasons: ['quote-expired-or-unbounded'] })
    }
  })
  it('rejects a different recipient, target or transaction chain after review', () => {
    const changedRecipient = fixture()
    changedRecipient.quote.recipient = target
    expect(evaluateTransaction(changedRecipient)).toMatchObject({
      allowed: false, reasons: ['account-recipient-or-target-mismatch']
    })

    const changedTarget = fixture()
    changedTarget.transaction.to = recipient
    expect(evaluateTransaction(changedTarget)).toMatchObject({
      allowed: false, reasons: ['account-recipient-or-target-mismatch']
    })

    const changedChain = fixture()
    changedChain.transaction.chainId = destination.chainId
    expect(evaluateTransaction(changedChain)).toMatchObject({ allowed: false, reasons: ['transaction-binding-mismatch'] })
  })
  it('rejects malformed amounts, chain identity and changed route versions', () => {
    for (const invalid of ['-1', '1.5', '01', '0', (2n ** 256n).toString()]) {
      const f = fixture(); f.quote.amount = invalid
      expect(evaluateTransaction(f).allowed).toBe(false)
    }
    const f = fixture(); f.evidence.source = { ...source, genesisHash: h('f') }; f.quote.routeVersion = '2'
    expect(evaluateTransaction(f).reasons).toEqual(expect.arrayContaining(['route-changed', 'deployment-chain-mismatch']))
  })
})
