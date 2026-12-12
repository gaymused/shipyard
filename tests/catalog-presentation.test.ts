import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const state = vi.hoisted(() => ({
  calls: [] as unknown[][],
  data: [] as unknown[] | object,
  count: 2
}))
vi.mock('@/lib/supabase/server', () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: () => ({
    rpc: (...args: unknown[]) => {
      state.calls.push(['rpc', ...args])
      const query: Record<string, (...args: unknown[]) => unknown> = {}
      for (const name of ['select', 'eq', 'is', 'lte', 'or', 'ilike', 'order'])
        query[name] = (...args) => {
          state.calls.push([name, ...args])
          return query
        }
      query.range = (...args) => {
        state.calls.push(['range', ...args])
        return Promise.resolve({ data: state.data, count: state.count, error: null })
      }
      return query
    }
  })
}))
import { GET } from '@/lib/records/catalog-route'

const request = (query: string) =>
  GET(new NextRequest('http://localhost/api/registry?network=studionet&' + query))
describe('application discovery snapshots and search', () => {
  beforeEach(() => {
    state.calls = []
    state.data = [
      { id: 'id', address: '0x123', network: 'studionet', application_name: 'Team Notes' }
    ]
    state.count = 2
  })
  it('binds name sorting and pagination to the same presentation snapshot', async () => {
    const first = await request('sort=name&limit=1')
    expect(first.status).toBe(200)
    expect((await first.json())[0].applicationName).toBe('Team Notes')
    const cursor = first.headers.get('X-Next-Cursor')!
    const snapshot = (state.calls.find((call) => call[0] === 'rpc')![2] as { p_snapshot: string })
      .p_snapshot
    expect(state.calls).toContainEqual([
      'order',
      'application_name',
      { ascending: true, nullsFirst: false }
    ])
    state.calls = []
    expect((await request('sort=name&limit=1&cursor=' + encodeURIComponent(cursor))).status).toBe(
      200
    )
    expect(state.calls).toContainEqual([
      'rpc',
      'catalog_deployments_at_time',
      { p_snapshot: snapshot },
      { count: 'exact' }
    ])
    expect((await request('sort=oldest&cursor=' + encodeURIComponent(cursor))).status).toBe(400)
  })
  it('passes names as a literal filter value rather than a raw OR expression', async () => {
    expect((await request('q=' + encodeURIComponent('Name_100%, owner'))).status).toBe(200)
    expect(state.calls).toContainEqual(['ilike', 'application_name', '%name\\_100\\%, owner%'])
    expect(state.calls.some((call) => call[0] === 'or')).toBe(false)
  })
  it('keeps address search bounded and rejects malformed addresses before querying', async () => {
    expect((await request('q=0xabcd')).status).toBe(200)
    expect(state.calls).toContainEqual([
      'or',
      'address.ilike.0xabcd%,deployer_wallet.ilike.0xabcd%'
    ])
    state.calls = []
    expect((await request('q=0xINVALID')).status).toBe(400)
    expect(state.calls).toEqual([])
  })
  it('does not silently treat an unexpected singleton response as an empty catalog', async () => {
    state.data = { private: 'database detail' }
    const response = await request('')
    expect(response.status).toBe(503)
    expect(await response.text()).not.toContain('database detail')
  })
  it('binds publisher categories and maintenance filters to the presentation snapshot', async () => {
    const first = await request('category=Utilities&maintenance=active&limit=1')
    expect(first.status).toBe(200)
    expect(state.calls).toContainEqual(['ilike', 'application_category', 'utilities'])
    expect(state.calls).toContainEqual(['eq', 'application_maintenance', 'active'])
    expect((await request('maintenance=unreported')).status).toBe(200)
    expect(state.calls).toContainEqual(['is', 'application_maintenance', null])
    const cursor = first.headers.get('X-Next-Cursor')!
    expect(
      (await request('category=Other&maintenance=active&cursor=' + encodeURIComponent(cursor)))
        .status
    ).toBe(400)
    expect((await request('maintenance=invented')).status).toBe(400)
  })
})
