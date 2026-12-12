import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const state = vi.hoisted(() => ({
  session: null as { address: string } | null,
  rpc: vi.fn(),
  quota: true,
  configured: true
}))
vi.mock('@/lib/auth/session', () => ({ getSession: async () => state.session }))
vi.mock('@/lib/supabase/server', () => ({
  isSupabaseConfigured: () => state.configured,
  getSupabaseAdmin: () => ({ rpc: state.rpc })
}))
vi.mock('@/lib/ratelimit', () => ({
  getClientIp: () => '127.0.0.1',
  rateLimit: async () => ({ allowed: state.quota, unavailable: !state.quota })
}))
import { GET, POST } from '@/app/api/workspaces/webhooks/route'

const workspace = '775358f1-a4d4-4f8f-a0fb-5f84cc43444d'
const body = {
  action: 'create',
  workspaceId: workspace,
  label: 'Receiver',
  endpoint: 'https://receiver.example/hook',
  topics: ['release.published']
}
const request = (data: Record<string, unknown> = body, origin = 'https://shipyard.example') =>
  new NextRequest('https://shipyard.example/api/workspaces/webhooks', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify(data)
  })
describe('workspace webhook HTTP trust boundary', () => {
  beforeEach(() => {
    vi.stubEnv('WEBHOOK_DELIVERY_ENABLED', 'true')
    vi.stubEnv('WEBHOOK_ALLOWED_ORIGINS', 'https://receiver.example')
    vi.stubEnv('WEBHOOK_ENCRYPTION_KEY', 'A'.repeat(43))
    state.session = { address: '0x' + 'a'.repeat(40) }
    state.quota = true
    state.configured = true
    state.rpc.mockReset().mockResolvedValue({ data: workspace, error: null })
  })
  afterEach(() => vi.unstubAllEnvs())
  it('denies anonymous and cross-origin mutations before accessing records', async () => {
    state.session = null
    expect((await POST(request())).status).toBe(401)
    state.session = { address: '0x' + 'a'.repeat(40) }
    expect((await POST(request(body, 'https://untrusted.invalid'))).status).toBe(403)
    expect(state.rpc).not.toHaveBeenCalled()
  })
  it('returns the signing secret once and persists only authenticated ciphertext with the session actor', async () => {
    const response = await POST(request()),
      result = await response.json()
    expect(response.status).toBe(201)
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(/^whsec_[A-Za-z0-9_-]{43}$/.test(result.signingSecret)).toBe(true)
    const [fn, args] = state.rpc.mock.calls[0]
    expect(fn).toBe('manage_workspace_webhook')
    expect(args.p_actor).toBe(state.session?.address)
    expect(args.p_secret).toMatch(/^v1\./)
    expect(args.p_secret).not.toContain(result.signingSecret)
  })
  it('rejects unsupported fields, duplicate topics and unregistered receiver origins before database mutations', async () => {
    for (const value of [
      { ...body, actor: '0x' + 'b'.repeat(40) },
      { ...body, topics: ['release.published', 'release.published'] },
      { ...body, endpoint: 'https://receiver.example.evil.invalid' },
      { ...body, endpoint: 'https://receiver.example/?token=secret' }
    ]) {
      expect((await POST(request(value))).status).toBe(400)
    }
    expect(state.rpc).not.toHaveBeenCalled()
  })
  it('fails closed without delivery configuration while preserving pause/removal access', async () => {
    vi.stubEnv('WEBHOOK_DELIVERY_ENABLED', 'false')
    expect((await POST(request())).status).toBe(503)
    expect(
      (
        await POST(
          request({ action: 'remove', workspaceId: workspace, id: workspace })
        )
      ).status
    ).toBe(200)
    expect(state.rpc.mock.calls[0][1].p_action).toBe('remove')
  })
  it('returns authorization failures without provider details and gates unavailable quota/storage', async () => {
    state.rpc.mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'private database details' }
    })
    const denied = await POST(request())
    expect(denied.status).toBe(403)
    expect(await denied.text()).not.toContain('private database')
    state.quota = false
    expect((await POST(request())).status).toBe(503)
    state.quota = true
    state.configured = false
    expect(
      (
        await GET(
          new NextRequest(
            'https://shipyard.example/api/workspaces/webhooks?workspaceId=' + workspace
          )
        )
      ).status
    ).toBe(503)
  })
})
