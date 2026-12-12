import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const state = vi.hoisted(() => ({ allowed: true, durable: false, queued: 0, reconciled: 0 }))
vi.mock('@/lib/ratelimit', () => ({
  getClientIp: () => '203.0.113.7',
  rateLimit: async (
    _key: string,
    _limit: number,
    _seconds: number,
    options: { requireDurable: boolean }
  ) => {
    state.durable = options.requireDurable
    return { allowed: state.allowed, unavailable: !state.allowed }
  },
}))
vi.mock('@/lib/supabase/server', () => ({
  isSupabaseConfigured: () => true,
  getSupabaseAdmin: vi.fn(),
}))
vi.mock('@/lib/records/maintenance', () => ({
  queueLegacyDeployments: async () => {
    state.queued++
    return { scanned: 0, eligible: 0, nextCursor: null }
  },
}))
vi.mock('@/lib/records/admission', () => ({
  reconcilePending: async (limit: number) => {
    state.reconciled = limit
    return { examined: 0, confirmed: 0 }
  },
}))
import { POST } from '@/app/api/admin/records/route'
import { GET } from '@/app/api/admin/analytics/route'

describe('public operations access requested by the owner', () => {
  beforeEach(() => {
    state.allowed = true
    state.queued = 0
    state.reconciled = 0
  })
  const request = (action: unknown) =>
    new NextRequest('http://localhost/api/admin/records', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action }),
    })
  it('allows both supported maintenance actions without cookies or wallet sessions', async () => {
    expect((await POST(request('queue-legacy'))).status).toBe(200)
    expect(state.queued).toBe(1)
    expect((await POST(request('reconcile'))).status).toBe(200)
    expect(state.reconciled).toBe(2)
  })
  it('keeps action validation and dependency failures', async () => {
    expect((await POST(request('delete-records'))).status).toBe(400)
    state.allowed = false
    expect((await POST(request('reconcile'))).status).toBe(503)
    expect(state.reconciled).toBe(0)
  })
  it('makes observation lookup public, uncached, and rate limited', async () => {
    const response = await GET(
      new NextRequest('http://localhost/api/admin/analytics?wallet=invalid')
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ walletHash: null })
    expect(response.headers.get('cache-control')).toContain('no-store')
    state.allowed = false
    expect((await GET(new NextRequest('http://localhost/api/admin/analytics'))).status).toBe(503)
  })
})
