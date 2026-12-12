import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
const owner = '0x' + '1'.repeat(40),
  address = '0x' + '2'.repeat(40),
  hash = '0x' + '3'.repeat(64)
const state = vi.hoisted(() => ({
  session: null as { address: string } | null,
  allowed: true,
  proof: 'confirmed',
  revision: 0,
  rpcError: null as null | { code: string },
  calls: [] as unknown[],
  found: true
}))
vi.mock('@/lib/genlayer/environment', () => ({ readEnvironmentIdentity: async () => 'fixture' }))
vi.mock('@/lib/auth/session', () => ({ getSession: async () => state.session }))
vi.mock('@/lib/ratelimit', () => ({
  getClientIp: () => 'client',
  rateLimit: async () => ({ allowed: state.allowed, retryAfter: 30 })
}))
vi.mock('@/lib/records/evidence', () => ({
  inspectDeployment: async () => ({
    status: state.proof,
    environment: { identity: 'fixture' },
    evidence: { sender: '0x' + '1'.repeat(40) }
  })
}))
vi.mock('@/lib/genlayer/client', () => ({
  checkedAddress: (value: string) => value,
  createReadClient: async () => ({
    getContractSchema: async () => ({
      ctor: { params: [], kwparams: {} },
      methods: { read: { params: [], kwparams: {}, readonly: true, payable: false, ret: 'string' } }
    })
  })
}))
vi.mock('@/lib/supabase/server', () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({
    from(table: string) {
      const filters: Record<string, unknown> = {}
      const query = {
        select: () => query,
        eq: (name: string, value: unknown) => {
          filters[name] = value
          return query
        },
        order: () => query,
        limit: () => query,
        maybeSingle: async () => ({
          data:
            table === 'contract_deployments' && state.found && filters.environment_id === 'fixture'
              ? {
                  id: 'fixture',
                  address: '0x' + '2'.repeat(40),
                  deploy_tx: '0x' + '3'.repeat(64),
                  deployer_wallet: '0x' + '1'.repeat(40),
                  environment_id: 'fixture'
                }
              : table === 'deployment_presentations' && state.revision > 0
                ? { revision: state.revision }
                : null,
          error: null
        })
      }
      return query
    },
    rpc: async (name: string, args: unknown) => {
      state.calls.push({ name, args })
      return { data: ++state.revision, error: state.rpcError }
    }
  })
}))
import { GET, PUT } from '@/lib/applications/route'
const presentation = {
  name: 'Notes',
  purpose: 'Read the recorded note.',
  category: 'Notes',
  maintenance: 'active',
  maintenanceNote: '',
  actions: [{ method: 'read', label: 'Read note', description: '', readonly: true, inputs: [] }]
}
const request = (body: unknown) =>
  new NextRequest('http://localhost/api/applications', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })
describe('application presentation API', () => {
  beforeEach(() => {
    state.session = { address: owner }
    state.allowed = true
    state.proof = 'confirmed'
    state.calls = []
    state.revision = 0
    state.rpcError = null
    state.found = true
  })
  it('does not relabel the same address from another environment as the requested deployment', async () => {
    const otherEnvironment = 'studionet:0x' + 'a'.repeat(64)
    const response = await GET(
      new NextRequest(
        `http://localhost/api/applications?network=studionet&address=${address}&environmentId=${otherEnvironment}`
      )
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ deployment: null, presentation: null })
    expect(
      (
        await GET(
          new NextRequest(
            `http://localhost/api/applications?network=studionet&address=${address}&environmentId=other-network:0x${'a'.repeat(64)}`
          )
        )
      ).status
    ).toBe(400)
  })
  it('requires a signed deploying wallet and refuses stale, missing or unsupported method evidence', async () => {
    const input = { network: 'studionet', address, expectedRevision: 0, presentation }
    state.session = null
    expect((await PUT(request(input))).status).toBe(401)
    state.session = { address: '0x' + '9'.repeat(40) }
    expect((await PUT(request(input))).status).toBe(403)
    state.session = { address: owner }
    state.proof = 'pending'
    expect((await PUT(request(input))).status).toBe(409)
    state.proof = 'confirmed'
    expect(
      (
        await PUT(
          request({
            ...input,
            presentation: {
              ...presentation,
              actions: [{ ...presentation.actions[0], method: 'missing' }]
            }
          })
        )
      ).status
    ).toBe(400)
    expect(state.calls).toEqual([])
  })
  it('derives publisher from the session, saves through an atomic revision operation, and reports conflicts', async () => {
    const input = { network: 'studionet', address, expectedRevision: 0, presentation }
    const response = await PUT(request(input))
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ revision: 1, publisher: owner })
    expect(state.calls[0]).toMatchObject({
      name: 'publish_deployment_presentation',
      args: { p_publisher: owner, p_expected_revision: 0 }
    })
    state.rpcError = { code: '40001' }
    expect((await PUT(request(input))).status).toBe(409)
    expect(state.calls).toHaveLength(1)
    expect((await PUT(request({ ...input, expectedRevision: 1 }))).status).toBe(409)
    expect(state.calls).toHaveLength(2)
  })
  it('allows public reads but rejects invalid identity, malformed updates, unknown ownership and rate limits', async () => {
    state.session = null
    expect(
      (
        await GET(
          new NextRequest(`http://localhost/api/applications?network=studionet&address=${address}`)
        )
      ).status
    ).toBe(200)
    expect(
      (
        await GET(
          new NextRequest(`http://localhost/api/applications?network=__proto__&address=${address}`)
        )
      ).status
    ).toBe(400)
    state.session = { address: owner }
    state.allowed = false
    expect((await PUT(request({}))).status).toBe(429)
    state.allowed = true
    expect(
      (await PUT(request({ network: 'studionet', address, expectedRevision: -1, presentation })))
        .status
    ).toBe(400)
    state.found = false
    expect(
      (await PUT(request({ network: 'studionet', address, expectedRevision: 0, presentation })))
        .status
    ).toBe(404)
  })
})
