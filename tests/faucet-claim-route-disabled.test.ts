import { expect, it, vi } from 'vitest'
import { POST } from '@/app/api/faucet/claim/route'
const mocks = vi.hoisted(() => ({ applicant: vi.fn(), rate: vi.fn() }))
vi.mock('@/lib/faucets/public-service', () => ({ authenticatedFaucetApplicant: mocks.applicant }))
vi.mock('@/lib/faucets/github-identity', () => ({ faucetGithubOrigin: () => 'https://staging.example.test' }))
vi.mock('@/lib/ratelimit', () => ({ getClientIp: () => '192.0.2.1', rateLimit: mocks.rate }))
it('keeps the actual public route closed even with successful identity, quotas and activation environment flags', async () => {
  mocks.applicant.mockResolvedValue({ accountDigest: `0x${'a'.repeat(64)}`, wallet: `0x${'1'.repeat(40)}`, githubCreatedAt: 0 })
  mocks.rate.mockResolvedValue({ allowed: true })
  vi.stubEnv('SHIPYARD_PUBLIC_FAUCET_ENABLED', 'true')
  vi.stubEnv('SHIPYARD_PUBLIC_FAUCET_JOURNAL_VERIFIED', 'true')
  try {
    const response = await POST(new Request('https://staging.example.test/api/faucet/claim', {
      method: 'POST', headers: { origin: 'https://staging.example.test', 'content-type': 'application/json' },
      body: JSON.stringify({ requestId: 'synthetic-disabled-claim-01' }) }))
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ status: 'unavailable', claimsEnabled: false })
    expect(response.headers.get('cache-control')).toBe('no-store')
  } finally { vi.unstubAllEnvs() }
})
