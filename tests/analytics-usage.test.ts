import { describe, expect, it } from 'vitest'
import { buildUsage, type UsageEvent } from '@/lib/analytics/usage'
import { analyticsRequestContext } from '@/lib/analytics/request-context'
import { analyticsEvent, safeReferrer } from '@/lib/analytics/event-policy'

const now = new Date('2026-12-13T12:00:00Z')
const session = '11111111-1111-4111-a111-111111111111'
const event = (overrides: Partial<UsageEvent> = {}): UsageEvent => ({
  event_name: 'page_viewed', created_at: '2026-12-13T11:00:00Z',
  session_id: session, wallet_hash: 'private-wallet-hash', network: null, template_id: null,
  metadata: { path: '/dashboard', country: 'NG', device: 'mobile', browser: 'Safari', referrer: 'direct', ingest_version: 3 },
  ...overrides,
})

describe('usage reporting', () => {
  it('fills calendar days, deduplicates sessions and separates views, actions and failures', () => {
    const usage = buildUsage([
      event(), event(), event({ created_at: '2026-12-12T23:30:00Z' }),
      event({ event_name: 'read_method_failed', network: 'studionet', metadata: {} }),
      event({ created_at: '2026-12-06T23:59:59Z' }),
      event({ created_at: '2026-12-13T13:00:00Z' }),
      event({ metadata: { path: '/admin/operations' } }),
    ], 7, now)
    expect(usage.summary).toEqual({ views: 3, actions: 1, failures: 1, sessions: 1, events: 4 })
    expect(usage.daily).toHaveLength(7)
    expect(usage.daily[0]).toEqual({ date: '2026-12-07', views: 0, actions: 0, sessions: 0 })
    expect(usage.daily.at(-1)).toEqual({ date: '2026-12-13', views: 2, actions: 1, sessions: 1 })
    expect(usage.hours[5][23]).toBe(1)
    expect(usage.hours[6][11]).toBe(3)
    expect(usage.networks).toEqual([{ key: 'studionet', count: 1 }])
    expect(JSON.stringify(usage)).not.toContain(session)
    expect(JSON.stringify(usage)).not.toContain('private-wallet-hash')
  })

  it('keeps missing historical dimensions unknown and normalizes older private routes', () => {
    const usage = buildUsage([
      event({ session_id: null, metadata: { path: '/interact/private-address?token=secret' } }),
      event({ metadata: { path: '/workspaces/private-id', referrer: 'https://search.example/path?key=secret' } }),
      event({ metadata: { path: '/', referrer: 'internal', country: 'XX' } }),
    ], 7, now)
    expect(usage.countries).toEqual([{ key: 'unknown', count: 3 }])
    expect(usage.coverage).toEqual({ withSession: 2, withCountry: 0, withDevice: 0, views: 3 })
    expect(usage.referrers).toEqual([{ key: 'search.example', count: 1 }, { key: 'unknown', count: 1 }])
    expect(JSON.stringify(usage)).not.toMatch(/private-address|private-id|secret/)
    expect(usage.pages.map(row => row.key)).toContain('/interact/:address')
    expect(usage.pages.map(row => row.key)).toContain('/workspaces/:id')
  })

  it('does not infer a conversion rate from independent deployment events', () => {
    const usage = buildUsage([event({event_name:'deployment_succeeded'}), event({event_name:'deployment_succeeded'})],7,now)
    expect(usage.workflow[0].count).toBe(0)
    expect(usage.workflow[1].count).toBe(2)
    expect(buildUsage([],30,now).daily).toHaveLength(30)
  })
})

describe('coarse audience dimensions', () => {
  it('derives categories without retaining IP or raw agent, and ignores local country claims', () => {
    const request = new Request('https://genshipyard.com', { headers: {
      'cf-ipcountry': 'NG', 'cf-connecting-ip': '192.0.2.1',
      'user-agent': 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
    } })
    expect(analyticsRequestContext(request, true)).toEqual({ country: 'NG', device: 'mobile', browser: 'Safari' })
    expect(analyticsRequestContext(request, false).country).toBe('unknown')
    expect(analyticsRequestContext(new Request('https://example.com'), true)).toEqual({ country: 'unknown', device: 'unknown', browser: 'unknown' })
    expect(analyticsEvent({ event:'page_viewed', metadata:{path:'/', country:'NG',device:'mobile',browser:'Safari'} })?.metadata).toEqual({path:'/'})
  })

  it('stores referring hosts only and remains stable through client and server validation', () => {
    expect(safeReferrer('https://www.search.example/path?token=secret#key')).toBe('search.example')
    expect(safeReferrer(safeReferrer('https://www.search.example/path')!)).toBe('search.example')
    expect(safeReferrer('https://genshipyard.com/dashboard')).toBe('internal')
    for (const value of ['https://name:secret@example.com', 'javascript:alert(1)', 'http://192.0.2.1', 'http://localhost']) expect(safeReferrer(value)).toBeNull()
  })
})
