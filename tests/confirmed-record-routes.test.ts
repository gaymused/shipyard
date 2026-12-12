import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  session: null as { address: string } | null,
  configured: true,
  response: { data: [] as unknown[], error: null as unknown },
  tables: [] as string[],
}))
vi.mock('@/lib/auth/session', () => ({ getSession: async () => state.session }))
vi.mock('@/lib/supabase/server', () => ({
  isSupabaseConfigured: () => state.configured,
  getSupabaseAdmin: () => ({
    from(table: string) {
      state.tables.push(table)
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        limit: () => Promise.resolve(state.response),
      }
      return query
    },
  }),
}))
import { GET as history } from '@/lib/records/history-route'
import { GET as activity } from '@/lib/records/activity-route'

describe('confirmed history and activity boundaries', () => {
  beforeEach(() => {
    state.session = null
    state.configured = true
    state.response = { data: [], error: null }
    state.tables = []
  })
  it('does not query private history for an anonymous browser', async () => {
    expect(await (await history()).json()).toMatchObject({ signedIn: false, deployments: [] })
    expect(state.tables).toEqual([])
  })
  it('returns exact environment identity and unknown deployment time without analytics', async () => {
    state.session = { address: `0x${'a'.repeat(40)}` }
    state.response.data = [
      {
        id: 'record',
        address: `0x${'b'.repeat(40)}`,
        deploy_tx: `0x${'c'.repeat(64)}`,
        environment_id: 'actual-environment',
        deployed_at: null,
        confirmed_at: '2026-12-10T00:00:00Z',
        source_hash: null,
        source_matched: false,
        consensus_environments: { network: 'studionet', chain_id: 61999 },
      },
    ]
    const response = await history()
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect((await response.json()).deployments[0]).toMatchObject({
      environmentId: 'actual-environment',
      deployedAt: null,
      evidence: 'finalized-successful',
    })
    expect(state.tables).toEqual(['contract_deployments'])
  })
  it('reads public activity only from confirmed catalog records', async () => {
    await activity()
    expect(state.tables).toEqual(['catalog_deployments'])
  })
  it('distinguishes an unavailable database from an empty catalog and hides raw errors', async () => {
    state.response.error = { message: 'private database internals' }
    const response = await activity()
    expect(response.status).toBe(503)
    expect(await response.text()).not.toContain('private database internals')
  })
})
