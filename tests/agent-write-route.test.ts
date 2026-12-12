import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
const state = vi.hoisted(() => ({ verify: vi.fn(), quota: true }))
vi.mock('@/lib/handoff/verify-write', () => ({
  verifyAgentWrite: (...args: unknown[]) => state.verify(...args)
}))
vi.mock('@/lib/ratelimit', () => ({
  getClientIp: () => 'local',
  rateLimit: async () => ({ allowed: state.quota, unavailable: !state.quota })
}))
import { POST } from '@/app/api/handoff/verify-write/route'
const body = {
  v: 1,
  hash: '0x' + '1'.repeat(64),
  expected: {
    network: 'studionet',
    environmentId: 'studionet:0x' + 'a'.repeat(64),
    sender: '0x' + 'b'.repeat(40),
    address: '0x' + 'c'.repeat(40),
    calldata: '0x0e00',
    sourceHash: '0x' + 'd'.repeat(64),
    valueBaseUnits: '0',
    maximumInitialDeposit: '100'
  }
}
const request = (value: unknown = body, origin = 'https://shipyard.example') =>
  new NextRequest('https://shipyard.example/api/handoff/verify-write', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify(value)
  })
describe('independent public write-verification boundary', () => {
  beforeEach(() => {
    state.quota = true
    state.verify
      .mockReset()
      .mockResolvedValue({ status: 'successful-finalized', intentMatched: true })
  })
  it('verifies only explicit original intent and returns uncached point-in-time evidence', async () => {
    const response = await POST(request())
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(state.verify).toHaveBeenCalledWith(body.hash, body.expected)
    expect(await response.json()).toMatchObject({ verificationVersion: 1, intentMatched: true })
  })
  it('accepts the local destination origin on a bind-all server and rejects a foreign browser', async () => {
    const local = (origin: string) =>
      new NextRequest('http://0.0.0.0:3013/api/handoff/verify-write', {
        method: 'POST',
        headers: { host: 'localhost:3013', origin, 'content-type': 'application/json' },
        body: JSON.stringify(body)
      })
    expect((await POST(local('http://localhost:3013'))).status).toBe(200)
    state.verify.mockClear()
    expect((await POST(local('https://outside.example'))).status).toBe(403)
    expect(state.verify).not.toHaveBeenCalled()
  })
  it('rejects secrets, unversioned and incomplete intent before making network reads', async () => {
    for (const invalid of [
      { ...body, privateKey: 'forbidden' },
      { ...body, v: 2 },
      { ...body, expected: { ...body.expected, seed: 'forbidden' } },
      { ...body, expected: { network: 'studionet' } }
    ])
      expect((await POST(request(invalid))).status).toBe(400)
    expect(state.verify).not.toHaveBeenCalled()
  })
  it('rejects foreign browser origins and fails closed when durable quotas are unavailable', async () => {
    expect((await POST(request(body, 'https://foreign.example'))).status).toBe(403)
    state.quota = false
    expect((await POST(request())).status).toBe(503)
    expect(state.verify).not.toHaveBeenCalled()
  })
})
