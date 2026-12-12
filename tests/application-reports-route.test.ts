import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
const state = vi.hoisted(() => ({
  session: null as { address: string; verification?: string; chainId?: number } | null,
  rpc: vi.fn(),
  allowed: true
}))
vi.mock('@/lib/auth/session', () => ({ getSession: async () => state.session }))
vi.mock('@/lib/supabase/server', () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({ rpc: state.rpc })
}))
vi.mock('@/lib/ratelimit', () => ({
  getClientIp: () => 'local',
  rateLimit: async () => ({ allowed: state.allowed, unavailable: !state.allowed })
}))
import { GET, POST } from '@/app/api/applications/reports/route'
const id = '775358f1-a4d4-4f8f-a0fb-5f84cc43444d',
  base = 'https://shipyard.example'
const body = {
  action: 'file',
  deploymentId: id,
  category: 'spam',
  details: 'A bounded factual qualification report.'
}
const request = (value: unknown = body, origin = base) =>
  new NextRequest(base + '/api/applications/reports', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify(value)
  })
describe('private application concerns', () => {
  beforeEach(() => {
    state.session = { address: '0x' + 'a'.repeat(40) }
    state.allowed = true
    state.rpc.mockReset().mockResolvedValue({ data: id, error: null })
  })
  it('requires signed sessions and same-origin writes before accepting text', async () => {
    state.session = null
    expect((await POST(request())).status).toBe(401)
    state.session = { address: '0x' + 'a'.repeat(40) }
    expect((await POST(request(body, 'https://foreign.example'))).status).toBe(403)
    expect(state.rpc).not.toHaveBeenCalled()
  })
  it('uses only the verified wallet and contract-session chain while protecting private responses', async () => {
    state.session = { address: '0x' + 'a'.repeat(40), verification: 'contract', chainId: 61999 }
    const response = await POST(request())
    expect(response.status).toBe(201)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(state.rpc).toHaveBeenCalledWith(
      'file_application_report',
      expect.objectContaining({ p_actor: state.session.address, p_chain: 61999, p_deployment: id })
    )
    expect(
      (await GET(new NextRequest(base + '/api/applications/reports?deploymentId=' + id))).status
    ).toBe(200)
  })
  it('rejects forged roles, invalid categories and oversize details', async () => {
    for (const invalid of [
      { ...body, actor: 'attacker' },
      { ...body, moderator: true },
      { ...body, category: 'invented' },
      { ...body, details: 'x'.repeat(2001) }
    ])
      expect((await POST(request(invalid))).status).toBe(400)
    expect(state.rpc).not.toHaveBeenCalled()
  })
  it('passes revision-protected resolution to database authorization and redacts denials', async () => {
    state.rpc.mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'private diagnostic' }
    })
    const response = await POST(
      request({
        action: 'resolve',
        reportId: id,
        revision: 1,
        message: 'A documented review outcome.'
      })
    )
    expect(response.status).toBe(403)
    expect(await response.text()).not.toContain('private diagnostic')
    state.rpc.mockResolvedValue({ data: null, error: { code: 'PT409' } })
    expect(
      (
        await POST(
          request({ action: 'respond', reportId: id, revision: 1, message: 'Publisher response.' })
        )
      ).status
    ).toBe(409)
    state.allowed = false
    expect((await POST(request())).status).toBe(503)
  })
})
