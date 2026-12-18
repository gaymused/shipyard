import { afterEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { GET, OPTIONS } from '@/app/api/networks/read/route'

const dependencies = vi.hoisted(() => ({ rateLimit: vi.fn(), read: vi.fn() }))
vi.mock('@/lib/ratelimit', () => ({ getClientIp: () => 'fixture-ip', rateLimit: dependencies.rateLimit }))
vi.mock('@/lib/genlayer/blockchain-read', () => ({ readBlockchainNetwork: dependencies.read }))

function request(query: string) {
  return new NextRequest(`https://shipyard.test/api/networks/read?${query}`, { headers: { origin: 'https://consumer.test' } })
}

afterEach(() => vi.resetAllMocks())

it('allows credential-free browser SDK reads and retains both durable quota boundaries', async () => {
  expect(OPTIONS().status).toBe(204)
  expect(OPTIONS().headers.get('access-control-allow-methods')).toBe('GET, OPTIONS')
  expect(OPTIONS().headers.get('access-control-allow-origin')).toBe('*')
  dependencies.rateLimit.mockResolvedValue({ allowed: true })
  dependencies.read.mockResolvedValue({ blockchainId: 'genlayer-mainnet', executionEnabled: false })
  const response = await GET(request('blockchain=genlayer-mainnet'))
  expect(response.status).toBe(200)
  expect(response.headers.get('access-control-allow-origin')).toBe('*')
  expect(response.headers.has('access-control-allow-credentials')).toBe(false)
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(dependencies.rateLimit.mock.calls).toEqual([
    ['blockchain-read:fixture-ip', 12, 60, { requireDurable: true }],
    ['blockchain-read:global', 120, 60, { requireDurable: true }],
  ])
  expect(dependencies.read).toHaveBeenCalledWith('genlayer-mainnet', undefined, expect.any(AbortSignal))
})

it('returns readable validation and quota errors before touching a blockchain provider', async () => {
  const invalid = await GET(request('blockchain=genlayer-testnet&blockchain=genlayer-mainnet'))
  expect(invalid.status).toBe(400)
  expect(invalid.headers.get('access-control-allow-origin')).toBe('*')
  expect(dependencies.rateLimit).not.toHaveBeenCalled()
  dependencies.rateLimit.mockResolvedValue({ allowed: false, retryAfter: 20 })
  const limited = await GET(request('blockchain=genlayer-mainnet'))
  expect(limited.status).toBe(429)
  expect(limited.headers.get('access-control-allow-origin')).toBe('*')
  expect(dependencies.read).not.toHaveBeenCalled()
})

it('denies global over-quota reads and sanitizes upstream failures for browser callers', async () => {
  dependencies.rateLimit.mockResolvedValueOnce({ allowed: true })
    .mockResolvedValueOnce({ allowed: false, retryAfter: 30 })
  const limited = await GET(request('blockchain=genlayer-testnet'))
  expect(limited.status).toBe(429)
  expect(dependencies.read).not.toHaveBeenCalled()
  dependencies.rateLimit.mockResolvedValue({ allowed: true })
  dependencies.read.mockRejectedValue(new Error('private upstream details'))
  const failed = await GET(request('blockchain=genlayer-testnet'))
  expect(failed.status).toBe(503)
  expect(failed.headers.get('access-control-allow-origin')).toBe('*')
  expect(await failed.json()).toEqual({ error: 'Blockchain reads could not be verified.', status: 'unavailable' })
})
