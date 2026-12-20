import { expect, it, vi } from 'vitest'
import { keccak256 } from 'viem'
import type { EmergencyPolicy } from '@/lib/guardian/policy'
import type { AdapterProposal, RouteRequest, VerifiedAdapter } from '@/lib/interoperability/orchestrate'
import { bridgeAdapter } from '@/lib/bridge/adapter'
import { beginSettlement } from '@/lib/settlement/monitor'
const h = (c: string) => `0x${c.repeat(64)}`
const account = `0x${'1'.repeat(40)}`, recipient = `0x${'2'.repeat(40)}`, target = `0x${'3'.repeat(40)}`
function fixture() {
  const request: RouteRequest = { id: 'fixture', source: { chainId: 4221, genesisHash: h('a') }, destination: { chainId: 84532, genesisHash: h('b') },
    sourceAsset: 'eip155:4221:native', destinationAsset: 'eip155:84532:native', account, recipient, amount: '10', minimumOutput: '9' }
  function adapter(id: string, fee: string, unit = `eip155:4221:${h('a')}:native`): VerifiedAdapter {
    const route = { id, version: '1', enabled: true, source: request.source, destination: request.destination, target,
      runtimeHash: h('c'), implementationHash: null, upgradeAuthority: 'fixture', selectors: ['0x12345678'], maxValue: '100', maxFee: '10' }
    const evidence = { id: 'proof', routeId: id, routeVersion: '1', target, source: request.source, destination: request.destination,
      observedAt: 1, expiresAt: 10000, sourceBlockHash: h('d'), targetRuntimeHash: h('c'), implementationHash: null, upgradeAuthority: 'fixture', independentReview: 'synthetic-only' }
    const proposal: AdapterProposal = { request: structuredClone(request), quote: { id: 'q', evidenceId: 'proof', routeId: id, routeVersion: '1',
      account, recipient, amount: '10', minimumOutput: '9', fee, value: '10', expiresAt: 10000, calldataHash: keccak256('0x12345678') },
      transaction: { chainId: 4221, from: account, to: target, data: '0x12345678', value: '10' }, feeUnit: unit, deliverySeconds: 30 }
    return { id, route, evidence, propose: vi.fn(async () => proposal), verify: vi.fn(async raw => raw as AdapterProposal) }
  }
  return { request, adapters: [adapter('expensive', '5'), adapter('cheap', '1')], mode: 'lowest-cost' as const,
    emergency: async (): Promise<EmergencyPolicy> => ({ disableAll: false, disabledChains: [], disabledRoutes: [] }), now: () => 1000 }
}

function local(readSettlement: Parameters<typeof bridgeAdapter>[0]['readSettlement'] = async identity => beginSettlement(identity)) {
  const f = fixture()
  const coordinator = bridgeAdapter({ adapter: f.adapters[0], emergency: () => f.emergency(), now: () => f.now(),
    readSettlement })
  return { f, coordinator }
}
it('builds only retained verified unsigned proposals once, ignoring returned view mutation', async () => {
  const { f, coordinator } = local()
  expect(await coordinator.supports(f.request)).toBe(true)
  const quoted = await coordinator.quote(f.request)
  expect(quoted).not.toBeNull()
  quoted!.proposal.transaction.to = account
  expect(await coordinator.buildTransactions(quoted!.handle, f.request)).toMatchObject([{ to: target }])
  expect(await coordinator.buildTransactions(quoted!.handle, f.request)).toBeNull()
  expect(await coordinator.buildTransactions('invented', f.request)).toBeNull()
})
it('reports unsupported when the deployed route evidence expires', async () => {
  const { f, coordinator } = local()
  f.now = () => f.adapters[0].evidence.expiresAt
  expect(await coordinator.supports(f.request)).toBe(false)
  expect(await coordinator.quote(f.request)).toBeNull()
  expect(f.adapters[0].propose).not.toHaveBeenCalled()
})
it('denies a Hyperlane adapter without an explicit provider-bound authority policy before calling it', async () => {
  const f = fixture()
  const adapter = { ...f.adapters[0], id: 'hyperlane' }
  const coordinator = bridgeAdapter({ adapter, emergency: f.emergency, now: f.now, readSettlement: async identity => beginSettlement(identity) })
  expect(await coordinator.supports(f.request)).toBe(false)
  expect(await coordinator.quote(f.request)).toBeNull()
  expect(adapter.propose).not.toHaveBeenCalled()
})
it('invalidates a retained Hyperlane quote if the observed authority changes before build', async () => {
  const f = fixture()
  const adapter = f.adapters[0]
  adapter.id = adapter.route.providerId = 'hyperlane'
  adapter.route.authorityConfigurationHash = adapter.evidence.authorityConfigurationHash = h('4')
  const coordinator = bridgeAdapter({ adapter, emergency: f.emergency, now: f.now, readSettlement: async identity => beginSettlement(identity) })
  const qualified = await coordinator.quote(f.request)
  expect(qualified).not.toBeNull()
  adapter.evidence.authorityConfigurationHash = h('5')
  expect(await coordinator.buildTransactions(qualified!.handle, f.request)).toBeNull()
})
it('rejects settlement state when a reader changes the original reference', async () => {
  const { f, coordinator } = local(async identity => {
    identity.messageId = 'different-message'
    return beginSettlement(identity)
  })
  await expect(coordinator.getRecoveryOptions({ routeId: f.adapters[0].route.id, routeVersion: '1',
    providerId: f.adapters[0].id, sourceChain: `eip155:4221:${h('a')}`,
    destinationChain: `eip155:84532:${h('b')}`, sourceTransaction: 'original-hash',
    messageId: 'original-message' })).rejects.toThrow('Settlement identity changed.')
})
it('rejects wallet changes, expiry, emergency and deployment drift between review and build', async () => {
  for (const attack of ['wallet', 'expiry', 'pause', 'runtime']) {
    const { f, coordinator } = local(), quote = await coordinator.quote(f.request)
    const request = structuredClone(f.request)
    if (attack === 'wallet') request.account = recipient
    if (attack === 'expiry') f.now = () => 10001
    if (attack === 'pause') f.emergency = async () => ({ disableAll: true, disabledChains: [], disabledRoutes: [] })
    if (attack === 'runtime') f.adapters[0].route.runtimeHash = h('e')
    expect(await coordinator.buildTransactions(quote!.handle, request)).toBeNull()
  }
})
it('keeps original monitoring available during pause and prohibits foreign recovery', async () => {
  const { f, coordinator } = local()
  const identity = { routeId: f.adapters[0].route.id, routeVersion: '1', providerId: f.adapters[0].id,
    sourceChain: `eip155:4221:${h('a')}`, destinationChain: `eip155:84532:${h('b')}`,
    sourceTransaction: 'original-hash', messageId: 'original-message' }
  f.emergency = async () => ({ disableAll: true, disabledChains: [], disabledRoutes: [] })
  f.adapters[0].route.version = '2'
  f.adapters[0].route.source.genesisHash = h('f')
  f.adapters[0].id = 'replacement-provider'
  expect(await coordinator.supports(f.request)).toBe(false)
  expect(await coordinator.quote(f.request)).toBeNull()
  expect(await coordinator.getRecoveryOptions(identity)).toMatchObject({ identity, signingPermitted: false, automaticRetryPermitted: false })
  await expect(coordinator.getStatus({ ...identity, providerId: 'foreign' })).rejects.toThrow()
})
it('bounds outstanding quote handles and rejects disabled/Mainnet before provider requests', async () => {
  const { f, coordinator } = local()
  for (let index = 0; index < 64; index++) expect(await coordinator.quote(f.request)).not.toBeNull()
  expect(await coordinator.quote(f.request)).toBeNull()
  const other = local(); other.f.adapters[0].route.source.chainId = 42424242
  expect(await other.coordinator.quote(other.f.request)).toBeNull()
  expect(other.f.adapters[0].propose).not.toHaveBeenCalled()
})

it('rejects current wallet or recipient mutation during the asynchronous emergency recheck', async () => {
  for (const field of ['account', 'recipient', 'amount', 'sourceAsset'] as const) {
    const { f, coordinator } = local()
    const quote = await coordinator.quote(f.request)
    expect(quote).not.toBeNull()
    const current = structuredClone(f.request)
    f.emergency = async () => {
      if (field === 'account' || field === 'recipient') current[field] = target
      else if (field === 'amount') current.amount = '11'
      else current.sourceAsset = 'substituted-asset'
      return { disableAll: false, disabledChains: [], disabledRoutes: [] }
    }
    expect(await coordinator.buildTransactions(quote!.handle, current)).toBeNull()
    expect(await coordinator.buildTransactions(quote!.handle, f.request)).toBeNull()
  }
})
