import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { GET } from '@/app/api/faucet/status/route'
import { FAUCET_PUBLIC_DEFAULTS } from '@/lib/faucets/public-policy'
const m = vi.hoisted(() => ({ rate: vi.fn(), reader: vi.fn(), blockchain: vi.fn(), summary: vi.fn() }))
vi.mock('@/lib/ratelimit', () => ({ getClientIp: () => '192.0.2.1', rateLimit: m.rate }))
vi.mock('@/lib/faucets/public-service', () => ({ publicFaucetReadService: m.reader }))
vi.mock('@/lib/genlayer/blockchain-read', () => ({ readBlockchainNetwork: m.blockchain }))
beforeEach(() => { vi.clearAllMocks(); vi.stubEnv('SHIPYARD_PUBLIC_FAUCET_TREASURY', ''); m.rate.mockResolvedValue({ allowed: true }); m.reader.mockReturnValue(null) })
afterEach(() => vi.unstubAllEnvs())
it('publishes the fifty GEN default but no fabricated distribution without a qualified journal', async () => {
  const response = await GET(new Request('https://example.test/api/faucet/status'))
  expect(await response.json()).toMatchObject({ claimsEnabled: false, distribution: null, balance: null, policy: { amountBaseUnits: (50n * 10n ** 18n).toString(), cooldownMs: 168 * 3600000 } })
  expect(m.blockchain).not.toHaveBeenCalled()
})
it('reports the exact verified ledger policy and whole-claim capacity without enabling execution', async () => {
  const policy = { ...FAUCET_PUBLIC_DEFAULTS, dailyAmountBaseUnits: (100n * 10n ** 18n).toString() }
  const distribution = { policy, wholeClaimCapacity: 2, dailyClaimsRemaining: 50, totalBaseUnits: '0', recipients: 0, daily: [], recent: [] }
  m.reader.mockReturnValue({ publicSummary: m.summary }); m.summary.mockResolvedValue(distribution)
  const body = await (await GET(new Request('https://example.test/api/faucet/status'))).json()
  expect(body).toMatchObject({ claimsEnabled: false, policy, distribution })
  expect(JSON.stringify(body)).not.toContain('accountDigest')
})
it('fails closed on durable quota loss and does not expose ledger facts', async () => {
  m.rate.mockResolvedValue({ allowed: false, unavailable: true })
  const response = await GET(new Request('https://example.test/api/faucet/status'))
  expect(response.status).toBe(503)
  expect(await response.json()).toEqual({ status: 'unavailable' })
  expect(m.reader).not.toHaveBeenCalled()
})
