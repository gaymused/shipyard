import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const state = vi.hoisted(() => ({
  session: null as { address: string } | null,
  rpc: vi.fn(),
  quota: true
}))
vi.mock('@/lib/auth/session', () => ({ getSession: async () => state.session }))
vi.mock('@/lib/supabase/server', () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({ rpc: state.rpc })
}))
vi.mock('@/lib/ratelimit', () => ({
  getClientIp: () => '127.0.0.1',
  rateLimit: async () => ({ allowed: state.quota, unavailable: !state.quota })
}))
import { GET as incidents, POST } from '@/app/api/workspaces/incidents/route'
import { GET as history } from '@/app/api/workspaces/history/route'

const workspace = '775358f1-a4d4-4f8f-a0fb-5f84cc43444d'
const url = 'https://shipyard.example/api/workspaces/'
const body = {
  action: 'create',
  workspaceId: workspace,
  title: 'Observed failure',
  description: 'Qualification incident',
  severity: 'high',
  assignee: '0x' + 'a'.repeat(40)
}
const post = (origin = 'https://shipyard.example') =>
  new NextRequest(url + 'incidents', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify(body)
  })
describe('private workspace operations routes', () => {
  beforeEach(() => {
    state.session = { address: '0x' + 'a'.repeat(40) }
    state.quota = true
    state.rpc.mockReset().mockResolvedValue({ data: { incidents: [] }, error: null })
    vi.stubEnv('SESSION_SECRET', 'long-secret-'.repeat(8))
  })
  afterEach(() => vi.unstubAllEnvs())
  it('requires sessions and same-origin writes before touching records', async () => {
    state.session = null
    expect((await POST(post())).status).toBe(401)
    expect((await history(new NextRequest(url + 'history?workspaceId=' + workspace))).status).toBe(
      401
    )
    state.session = { address: '0x' + 'a'.repeat(40) }
    expect((await POST(post('https://foreign.invalid'))).status).toBe(403)
    expect(state.rpc).not.toHaveBeenCalled()
  })
  it('passes only verified actor and bounded command to the database and returns uncached data', async () => {
    state.rpc.mockResolvedValue({ data: workspace, error: null })
    const result = await POST(post())
    expect(result.status).toBe(201)
    expect(state.rpc.mock.calls[0][1].p_actor).toBe(state.session?.address)
    expect(result.headers.get('cache-control')).toBe('private, no-store')
    state.rpc.mockResolvedValue({ data: { incidents: [] }, error: null })
    expect(
      (await incidents(new NextRequest(url + 'incidents?workspaceId=' + workspace))).status
    ).toBe(200)
  })
  it('signs continuation only for the current view and rejects moving it to another section', async () => {
    state.rpc.mockResolvedValue({
      data: {
        section: 'audit',
        snapshot: '100',
        rows: [],
        hasMore: true,
        nextBefore: '50',
        coverage: 'fixture'
      },
      error: null
    })
    const result = await history(new NextRequest(url + 'history?workspaceId=' + workspace))
    expect(result.status).toBe(200)
    const first = await result.json()
    expect(first.nextCursor).toEqual(expect.any(String))
    state.rpc.mockClear()
    const wrong = await history(
      new NextRequest(
        url + 'history?workspaceId=' + workspace + '&section=releases&cursor=' + first.nextCursor
      )
    )
    expect(wrong.status).toBe(400)
    expect(state.rpc).not.toHaveBeenCalled()
  })
  it('redacts dependency errors and exposes optimistic concurrency conflicts', async () => {
    state.rpc.mockResolvedValue({
      data: null,
      error: { code: 'PT409', message: 'database internals' }
    })
    const conflict = await POST(post())
    expect(conflict.status).toBe(409)
    expect(await conflict.text()).not.toContain('database internals')
    state.quota = false
    expect((await POST(post())).status).toBe(503)
  })
})
