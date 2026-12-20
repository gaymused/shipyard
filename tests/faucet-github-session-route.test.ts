import { beforeEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { GET } from '@/app/api/faucet/auth/session/route'

const { rateLimit, readFaucetGithubSession } = vi.hoisted(() => ({ rateLimit: vi.fn(), readFaucetGithubSession: vi.fn() }))
vi.mock('@/lib/ratelimit', () => ({ rateLimit, getClientIp: () => 'fixture-client' }))
vi.mock('@/lib/faucets/github-identity', () => ({ FAUCET_GITHUB_COOKIE: 'shipyard_faucet_github', readFaucetGithubSession }))
beforeEach(() => vi.resetAllMocks())

it('does not read sessions when durable quota enforcement fails', async () => {
  rateLimit.mockResolvedValueOnce({ allowed: false, unavailable: true, retryAfter: 30 })
  const response = await GET(new NextRequest('https://example.test/api/faucet/auth/session', { headers: { cookie: 'shipyard_faucet_github=fixture' } }))
  expect(response.status).toBe(503)
  expect(readFaucetGithubSession).not.toHaveBeenCalled()
  expect(rateLimit).toHaveBeenCalledWith('faucet-oauth-session:fixture-client', 12, 60, { requireDurable: true })
})

it('requires both quotas before returning authenticated status without identity', async () => {
  rateLimit.mockResolvedValue({ allowed: true })
  readFaucetGithubSession.mockResolvedValue({ accountDigest: 'private' })
  const response = await GET(new NextRequest('https://example.test/api/faucet/auth/session', { headers: { cookie: 'shipyard_faucet_github=fixture' } }))
  expect(await response.json()).toEqual({ authenticated: true })
  expect(rateLimit).toHaveBeenCalledWith('faucet-oauth-session:global', 120, 60, { requireDurable: true })
})
