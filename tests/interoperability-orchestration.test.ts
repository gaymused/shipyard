import { expect, it, vi } from 'vitest'
import { keccak256 } from 'viem'
import type { EmergencyPolicy } from '@/lib/guardian/policy'
import { orchestrateRoutes, type AdapterProposal, type RouteRequest, type VerifiedAdapter } from '@/lib/interoperability/orchestrate'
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
it('filters unsafe proposals before ranking exact comparable fees', async () => {
  const f = fixture(); f.adapters[1].evidence.targetRuntimeHash = h('e')
  const result = await orchestrateRoutes(f)
  expect(result.proposals.map(item => item.providerId)).toEqual(['expensive'])
  expect(result.unavailableProviders).toEqual(['cheap'])
  expect(f.adapters[1].propose).not.toHaveBeenCalled()
  expect((await orchestrateRoutes(fixture())).proposals.map(item => item.providerId)).toEqual(['cheap', 'expensive'])
})
it('requires fresh deployment evidence before sharing quote inputs', async () => {
  const f = fixture()
  f.adapters[0].evidence.expiresAt = 1000
  f.adapters[1].evidence.independentReview = ' '
  expect((await orchestrateRoutes(f)).proposals).toEqual([])
  for (const adapter of f.adapters) expect(adapter.propose).not.toHaveBeenCalled()
})
it('rechecks deployment evidence freshness before handing a response to verification', async () => {
  const f = fixture()
  const [adapter] = f.adapters
  f.adapters = [adapter]
  let now = 1000
  f.now = () => now
  vi.mocked(adapter.propose).mockImplementationOnce(async () => {
    now = adapter.evidence.expiresAt
    return null
  })
  expect((await orchestrateRoutes(f)).proposals).toEqual([])
  expect(adapter.propose).toHaveBeenCalledOnce()
  expect(adapter.verify).not.toHaveBeenCalled()
})
it('requires the adapter identity to agree with its configured policy provider', async () => {
  const f = fixture()
  f.adapters[0].route.providerId = 'other-provider'
  f.adapters[1].route.providerId = f.adapters[1].id
  f.emergency = async () => ({ disableAll: false, disabledRoutes: [], disabledChains: [],
    disabledProviders: [f.adapters[0].id] })
  expect((await orchestrateRoutes(f)).proposals.map(item => item.providerId)).toEqual(['cheap'])
  expect(f.adapters[0].propose).not.toHaveBeenCalled()
})
it('withholds quote inputs when chain IDs match even if registry genesis values differ', async () => {
  const f = fixture()
  f.request.destination = { chainId: f.request.source.chainId, genesisHash: h('f') }
  for (const adapter of f.adapters) adapter.route.destination = f.request.destination
  expect((await orchestrateRoutes(f)).proposals).toEqual([])
  for (const adapter of f.adapters) expect(adapter.propose).not.toHaveBeenCalled()
})
it('rejects bound request, asset or calldata manipulation independently of provider claims', async () => {
  for (const kind of ['asset', 'calldata', 'minimum']) {
    const f = fixture()
    f.adapters[0].verify = async raw => {
      const p = raw as AdapterProposal
      if (kind === 'asset') p.request.destinationAsset = 'foreign'
      if (kind === 'calldata') p.transaction.data += '00'
      if (kind === 'minimum') p.quote.minimumOutput = '1'
      return p
    }
    expect((await orchestrateRoutes(f)).proposals.map(item => item.providerId)).toEqual(['cheap'])
  }
})
it('keeps incomparable units stable and never bypasses emergency checks for fastest mode', async () => {
  const f = fixture()
  f.adapters[1].verify = async raw => ({ ...raw as AdapterProposal, feeUnit: `eip155:84532:${h('b')}:native` })
  expect((await orchestrateRoutes(f)).ranking).toBe('stable')
  expect((await orchestrateRoutes(f)).proposals.map(item => item.providerId)).toEqual(['expensive', 'cheap'])
  expect((await orchestrateRoutes({ ...fixture(), mode: 'fastest', emergency: async () => ({ disableAll: true, disabledRoutes: [], disabledChains: [] }) })).proposals).toEqual([])
})
it('does not send user quote inputs to disabled, prohibited or wrong-chain providers', async () => {
  const paused = fixture()
  paused.emergency = async () => ({ disableAll: false, disabledRoutes: ['expensive'], disabledChains: [] })
  expect((await orchestrateRoutes(paused)).proposals.map(item => item.providerId)).toEqual(['cheap'])
  expect(paused.adapters[0].propose).not.toHaveBeenCalled()

  const blocked = fixture()
  blocked.adapters[0].route.enabled = false
  blocked.adapters[1].route.source = { chainId: 42424242, genesisHash: h('c') }
  expect((await orchestrateRoutes(blocked)).proposals).toEqual([])
  for (const adapter of blocked.adapters) expect(adapter.propose).not.toHaveBeenCalled()

  const wrongGenesis = fixture()
  wrongGenesis.adapters[0].route.destination = { chainId: 84532, genesisHash: h('f') }
  expect((await orchestrateRoutes(wrongGenesis)).proposals.map(item => item.providerId)).toEqual(['cheap'])
  expect(wrongGenesis.adapters[0].propose).not.toHaveBeenCalled()
})
it('withholds quote requests when emergency policy cannot be read', async () => {
  const f = fixture()
  f.emergency = async () => { throw new Error('Unavailable') }
  expect((await orchestrateRoutes(f)).proposals).toEqual([])
  for (const adapter of f.adapters) expect(adapter.propose).not.toHaveBeenCalled()
})
it('rejects malformed account intent before sharing it with any provider', async () => {
  const f = fixture()
  f.request.recipient = 'invalid'
  expect((await orchestrateRoutes(f)).proposals).toEqual([])
  for (const adapter of f.adapters) expect(adapter.propose).not.toHaveBeenCalled()
})
it('withholds adapter verification after the route is paused during proposal', async () => {
  const f = fixture()
  const adapter = f.adapters[0]
  f.adapters = [adapter]
  let paused = false
  f.emergency = async () => ({ disableAll: paused, disabledRoutes: [], disabledChains: [] })
  vi.mocked(adapter.propose).mockImplementationOnce(async () => { paused = true; return {} })
  expect((await orchestrateRoutes(f)).proposals).toEqual([])
  expect(adapter.propose).toHaveBeenCalledOnce()
  expect(adapter.verify).not.toHaveBeenCalled()
})
it('withholds adapter verification after trusted deployment configuration drifts', async () => {
  const f = fixture()
  const adapter = f.adapters[0]
  f.adapters = [adapter]
  vi.mocked(adapter.propose).mockImplementationOnce(async () => {
    adapter.evidence.targetRuntimeHash = h('f')
    return {}
  })
  expect((await orchestrateRoutes(f)).proposals).toEqual([])
  expect(adapter.propose).toHaveBeenCalledOnce()
  expect(adapter.verify).not.toHaveBeenCalled()
})
it('shares only declared quote inputs with adapters', async () => {
  const f = fixture()
  const request = { ...f.request, session: 'internal', source: { ...f.request.source, providerToken: 'internal' } }
  expect((await orchestrateRoutes({ ...f, request })).proposals).toHaveLength(2)
  for (const adapter of f.adapters) {
    expect(adapter.propose).toHaveBeenCalledExactlyOnceWith(f.request, expect.any(AbortSignal))
    expect(adapter.verify).toHaveBeenCalledExactlyOnceWith(expect.anything(), f.request)
  }
})
it('treats provider outages, expired final clock and malformed input as unavailable', async () => {
  const f = fixture(); f.adapters[0].propose = async () => { throw new Error('private') }
  expect((await orchestrateRoutes(f)).proposals.map(item => item.providerId)).toEqual(['cheap'])
  expect((await orchestrateRoutes({ ...fixture(), now: () => 10000 })).proposals).toEqual([])
  expect((await orchestrateRoutes(null as never)).proposals).toEqual([])
})
it('rejects live route destination drift during final policy resolution', async () => {
  const f = fixture(); let reads = 0
  f.emergency = async () => {
    if (++reads === 4) {
      f.adapters[0].route.destination = { chainId: 11155111, genesisHash: h('f') }
      f.adapters[0].evidence.destination = f.adapters[0].route.destination
    }
    return { disableAll: false, disabledChains: [], disabledRoutes: [] }
  }
  expect((await orchestrateRoutes(f)).proposals.map(item => item.providerId)).toEqual(['cheap'])
})
it('bounds unavailable final policy and rejects ticker-only fee identities', async () => {
  vi.useFakeTimers()
  try {
    const f = fixture(); let reads = 0
    f.emergency = () => ++reads === 4 ? new Promise(() => {}) : Promise.resolve({ disableAll: false, disabledChains: [], disabledRoutes: [] })
    const pending = orchestrateRoutes(f)
    await vi.advanceTimersByTimeAsync(1001)
    expect((await pending).proposals).toEqual([])
    const bad = fixture(); bad.adapters[0].verify = async raw => ({ ...raw as AdapterProposal, feeUnit: 'ETH' })
    expect((await orchestrateRoutes(bad)).proposals.map(item => item.providerId)).toEqual(['cheap'])
  } finally { vi.useRealTimers() }
})
it('does not verify a provider response after its timeout', async () => {
  vi.useFakeTimers()
  try {
    const f = fixture(); let resolve: (value: unknown) => void = () => {}
    f.adapters = [f.adapters[0]]
    f.adapters[0].propose = () => new Promise(done => { resolve = done })
    const pending = orchestrateRoutes(f)
    await vi.advanceTimersByTimeAsync(5001)
    expect((await pending).proposals).toEqual([])
    resolve({})
    await Promise.resolve()
    expect(f.adapters[0].verify).not.toHaveBeenCalled()
  } finally { vi.useRealTimers() }
})
