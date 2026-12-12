import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
const state = vi.hoisted(() => ({
  session: null as { address: string; verification?: string; chainId?: number } | null,
  record: { sender: '0x' + 'a'.repeat(40), address: '0x' + 'b'.repeat(40), kind: 'write' },
  read: vi.fn(),
  guidance: vi.fn(),
  quota: true
}))
vi.mock('@/lib/auth/session', () => ({ getSession: async () => state.session }))
vi.mock('@/lib/supabase/server', () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => {
    const query = { select: () => query, eq: () => query, maybeSingle: () => state.read() }
    return { from: () => query }
  }
}))
vi.mock('@/lib/ratelimit', () => ({
  getClientIp: () => 'local',
  rateLimit: async () => ({ allowed: state.quota, unavailable: !state.quota })
}))
vi.mock('@/lib/records/recovery-guidance', () => ({
  inspectRecoveryGuidance: (...args: unknown[]) => state.guidance(...args)
}))
import { GET } from '@/app/api/receipts/recovery/route'
const environmentId = 'studionet:0x' + '1'.repeat(64),
  hash = '0x' + '2'.repeat(64)
const request = () =>
  new NextRequest(
    `https://shipyard.example/api/receipts/recovery?environmentId=${environmentId}&hash=${hash}`
  )
describe('private recovery guidance route', () => {
  beforeEach(() => {
    state.session = { address: '0x' + 'a'.repeat(40) }
    state.quota = true
    state.read.mockReset().mockResolvedValue({ data: state.record, error: null })
    state.guidance.mockReset().mockResolvedValue({ status: 'terminal', actions: [] })
  })
  it('requires the actual submitting wallet before making fresh network reads', async () => {
    state.session = null
    expect((await GET(request())).status).toBe(401)
    state.session = { address: '0x' + 'c'.repeat(40) }
    expect((await GET(request())).status).toBe(403)
    expect(state.guidance).not.toHaveBeenCalled()
  })
  it('binds read-only guidance to exact stored identity and sends no cached authorization', async () => {
    const response = await GET(request())
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(state.guidance).toHaveBeenCalledWith({
      network: 'studionet',
      environmentId,
      hash,
      sender: state.record.sender,
      address: state.record.address
    })
  })
  it('rejects incompatible contract sessions, malformed references and quota failures', async () => {
    state.session = { address: state.record.sender, verification: 'contract', chainId: 1 }
    expect((await GET(request())).status).toBe(403)
    state.session = { address: state.record.sender }
    expect(
      (await GET(new NextRequest('https://shipyard.example/api/receipts/recovery?hash=invalid')))
        .status
    ).toBe(400)
    state.quota = false
    expect((await GET(request())).status).toBe(503)
    expect(state.guidance).not.toHaveBeenCalled()
  })
})
