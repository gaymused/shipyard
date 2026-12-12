import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const state = vi.hoisted(() => ({
  session: { address: '0x' + 'a'.repeat(40) } as { address: string } | null,
  rpc: vi.fn(),
  health: vi.fn(),
  quota: true
}))
vi.mock('@/lib/auth/session', () => ({ getSession: async () => state.session }))
vi.mock('@/lib/supabase/server', () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({ rpc: state.rpc })
}))
vi.mock('@/lib/ratelimit', () => ({
  getClientIp: () => '127.0.0.1',
  rateLimit: async () => ({ allowed: state.quota })
}))
vi.mock('@/lib/workspaces/deployment-health', () => ({
  inspectDeploymentHealth: (...args: unknown[]) => state.health(...args)
}))
import { GET, POST } from '@/app/api/workspaces/releases/route'
import { POST as originalWorkspacePost } from '@/app/api/workspaces/route'

const id = '775358f1-a4d4-4f8f-a0fb-5f84cc43444d'
const base = 'https://shipyard.example'
const context = () => ({
  deployment: {
    id,
    address: '0x' + 'b'.repeat(40),
    network: 'studionet',
    environmentId: 'studionet:0x' + '1'.repeat(64),
    sourceHash: '0x' + '2'.repeat(64),
    schema: {
      ctor: { params: [], kwparams: {} },
      methods: { get_value: { params: [['key', 'string']], kwparams: {}, readonly: true } }
    }
  },
  presentation: {
    revision: 3,
    presentation: {
      name: 'Value lookup',
      purpose: 'Read a value.',
      category: 'Utilities',
      maintenance: 'active',
      maintenanceNote: '',
      actions: [
        {
          method: 'get_value',
          label: 'Read value',
          description: '',
          readonly: true,
          inputs: [{ name: 'key', label: 'Key', help: '', example: 'counter' }]
        }
      ]
    }
  }
})
const body = {
  workspaceId: id,
  applicationId: id,
  deploymentId: id,
  label: '1.0.0',
  notes: '',
  documentation: '',
  migrationReport: '',
  presentationRevision: 3,
  actor: 'forged',
  sdk: 'forged',
  checkedAt: 'forged'
}
const post = (overrides = {}, origin = base) =>
  new NextRequest(base + '/api/workspaces/releases', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify({ ...body, ...overrides })
  })

describe('release-pinned publisher actions', () => {
  beforeEach(() => {
    state.session = { address: '0x' + 'a'.repeat(40) }
    state.quota = true
    state.rpc.mockReset().mockResolvedValue({ data: context(), error: null })
    state.health
      .mockReset()
      .mockResolvedValue({ status: 'matched', checkedAt: '2026-12-11T12:00:00Z' })
  })
  afterEach(() => vi.restoreAllMocks())
  it('keeps the original publication URL behind the same configuration review boundary', async () => {
    state.rpc
      .mockResolvedValueOnce({ data: context(), error: null })
      .mockResolvedValueOnce({ data: id, error: null })
    expect((await originalWorkspacePost(post({ action: 'release' }))).status).toBe(201)
    expect(state.rpc.mock.calls[1][0]).toBe('publish_configured_workspace_release')
    state.rpc.mockClear()
    expect(
      (await originalWorkspacePost(post({ action: 'release', presentationRevision: undefined })))
        .status
    ).toBe(400)
    expect(state.rpc).not.toHaveBeenCalled()
  })
  it('denies missing sessions and foreign origins before accessing records', async () => {
    state.session = null
    expect((await POST(post())).status).toBe(401)
    state.session = { address: '0x' + 'a'.repeat(40) }
    expect((await POST(post({}, 'https://foreign.example'))).status).toBe(403)
    expect(state.rpc).not.toHaveBeenCalled()
  })
  it('pins only the explicitly reviewed immutable revision and server-owned runtime evidence', async () => {
    state.rpc
      .mockResolvedValueOnce({ data: context(), error: null })
      .mockResolvedValueOnce({ data: id, error: null })
    const response = await POST(post())
    expect(response.status).toBe(201)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(state.rpc.mock.calls[1]).toEqual([
      'publish_configured_workspace_release',
      expect.objectContaining({
        p_actor: state.session?.address,
        p_sdk: 'genlayer-js@2.2.0',
        p_presentation_revision: 3,
        p_checked_at: '2026-12-11T12:00:00Z'
      })
    ])
  })
  it('rejects a stale reviewed revision, changed permissions and invalid input examples configuration before runtime work', async () => {
    expect((await POST(post({ presentationRevision: 2 }))).status).toBe(409)
    const invalid = context()
    invalid.presentation.presentation.actions[0].readonly = false
    state.rpc.mockResolvedValue({ data: invalid, error: null })
    expect((await POST(post())).status).toBe(400)
    expect((await POST(post({ presentationRevision: '3' }))).status).toBe(400)
    expect(state.health).not.toHaveBeenCalled()
  })
  it.each(['environment-drift', 'deployment-drift', 'partial', 'unavailable'])(
    'does not publish when current checks report %s',
    async (status) => {
      state.health.mockResolvedValue({ status })
      expect((await POST(post())).status).toBe(409)
      expect(state.rpc).toHaveBeenCalledTimes(1)
    }
  )
  it('repeats publication authorization and redacts dependency errors', async () => {
    state.rpc.mockResolvedValueOnce({ data: context(), error: null }).mockResolvedValueOnce({
      data: null,
      error: { code: '42501', message: 'private database detail' }
    })
    const response = await POST(post())
    expect(response.status).toBe(403)
    expect(await response.text()).not.toContain('private database detail')
  })
  it('reads an explicit private release without substituting the latest deployment presentation', async () => {
    const response = await GET(
      new NextRequest(base + `/api/workspaces/releases?workspaceId=${id}&releaseId=${id}`)
    )
    expect(response.status).toBe(200)
    expect(state.rpc.mock.calls[0]).toEqual([
      'read_workspace_release_experience',
      { p_workspace: id, p_actor: state.session?.address, p_release: id }
    ])
    expect(
      (
        await GET(
          new NextRequest(
            base + `/api/workspaces/releases?workspaceId=${id}&releaseId=${id}&deploymentId=${id}`
          )
        )
      ).status
    ).toBe(400)
  })
})
