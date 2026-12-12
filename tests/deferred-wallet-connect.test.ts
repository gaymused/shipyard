import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const state = vi.hoisted(() => ({
  chains: [] as number[],
  setup: vi.fn(),
  authorized: vi.fn(async () => true),
  connect: vi.fn(),
}))
vi.mock('@wagmi/connectors/walletConnect', () => ({
  walletConnect: () => () => ({
    id: 'walletConnect',
    setup: state.setup,
    isAuthorized: state.authorized,
    connect: state.connect,
    getRequestedChainsIds: async () => state.chains,
  }),
}))
import { deferredWalletConnect } from '@/lib/deferred-wallet-connect'
describe('deferred remote wallet initialization', () => {
  beforeEach(() => {
    state.chains = []
    vi.clearAllMocks()
    vi.stubGlobal('window', undefined)
  })
  afterEach(() => vi.unstubAllGlobals())
  const connector = () =>
    deferredWalletConnect({ projectId: 'test', showQrModal: false })(
      {} as Parameters<ReturnType<typeof deferredWalletConnect>>[0]
    )
  it('never initializes the provider during server rendering', async () => {
    state.chains = [61999]
    const remote = connector()
    await remote.setup?.()
    expect(await remote.isAuthorized()).toBe(false)
    expect(state.setup).not.toHaveBeenCalled()
    expect(state.authorized).not.toHaveBeenCalled()
  })
  it('keeps an unused browser connector lazy while preserving an explicit connect action', async () => {
    vi.stubGlobal('window', {})
    const remote = connector()
    await remote.setup?.()
    expect(await remote.isAuthorized()).toBe(false)
    expect(state.setup).not.toHaveBeenCalled()
    expect(remote.connect).toBe(state.connect)
  })
  it('restores the original setup and authorization behavior for a previous browser session', async () => {
    vi.stubGlobal('window', {})
    state.chains = [61999]
    const remote = connector()
    await remote.setup?.()
    expect(await remote.isAuthorized()).toBe(true)
    expect(state.setup).toHaveBeenCalledTimes(1)
    expect(state.authorized).toHaveBeenCalledTimes(1)
  })
})
