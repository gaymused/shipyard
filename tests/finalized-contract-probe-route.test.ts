import { beforeEach, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/networks/finalized-probe/route'

const { rateLimit, readFinalizedProbe } = vi.hoisted(() => ({ rateLimit: vi.fn(), readFinalizedProbe: vi.fn() }))
vi.mock('@/lib/ratelimit', () => ({ rateLimit, getClientIp: () => 'fixture-client' }))
vi.mock('@/lib/genlayer/finalized-read-probe-server', () => ({ readFinalizedProbe }))

const origin = 'http://localhost:3000'
function request(query: string, options: RequestInit = {}) {
  return new Request(`${origin}/api/networks/finalized-probe?${query}`, { method: 'POST', headers: { origin }, ...options })
}

beforeEach(() => {
  vi.resetAllMocks()
  rateLimit.mockResolvedValue({ allowed: true })
})

it('only passes the selected fixed deployment and requires durable request quotas', async () => {
  for (const network of ['testnet-clarke', 'testnet-bradbury']) {
    readFinalizedProbe.mockResolvedValueOnce({ network, value: 'fixture', finality: 'finalized' })
    expect(await (await POST(request(`network=${network}`))).json()).toEqual({ network, value: 'fixture', finality: 'finalized' })
    expect(readFinalizedProbe).toHaveBeenLastCalledWith(network, expect.any(AbortSignal))
  }
  expect(rateLimit).toHaveBeenCalledWith('finalized-contract-probe:fixture-client', 4, 60, { requireDurable: true })
  expect(rateLimit).toHaveBeenCalledWith('finalized-contract-probe:global', 30, 60, { requireDurable: true })
})

it('accepts a zero-length body stream as supplied by the Next adapter', async () => {
  readFinalizedProbe.mockResolvedValueOnce({ network: 'testnet-bradbury', value: 'fixture' })
  expect((await POST(request('network=testnet-bradbury', { body: '' }))).status).toBe(200)
})

it('rejects extra input, caller-provided RPC bodies, cross-origin origins and unrelated networks', async () => {
  for (const query of ['network=genlayer-mainnet', 'network=testnet-clarke&network=testnet-bradbury', 'network=testnet-clarke&address=0x123'])
    expect((await POST(request(query))).status).toBe(400)
  expect((await POST(request('network=testnet-clarke', { body: '{}' }))).status).toBe(400)
  expect((await POST(request('network=testnet-clarke', { headers: { origin: 'https://other.example' } }))).status).toBe(403)
  expect(rateLimit).not.toHaveBeenCalled()
  expect(readFinalizedProbe).not.toHaveBeenCalled()
})

it('fails closed on quota service failures and sanitizes upstream errors', async () => {
  rateLimit.mockResolvedValueOnce({ allowed: false, unavailable: true, retryAfter: 30 })
  expect((await POST(request('network=testnet-bradbury'))).status).toBe(503)
  expect(readFinalizedProbe).not.toHaveBeenCalled()
  readFinalizedProbe.mockRejectedValueOnce(new Error('provider internal error'))
  const failed = await POST(request('network=testnet-bradbury'))
  expect(failed.status).toBe(503)
  expect(await failed.json()).toEqual({ error: 'The finalized contract read could not be verified.' })
})
