import { describe, expect, it } from 'vitest'
import { analyticsEvent, safeAnalyticsPath } from '@/lib/analytics/event-policy'

describe('analytics metadata privacy and evidence boundaries', () => {
  it('drops arbitrary sensitive metadata and client ownership claims', () => {
    const event = analyticsEvent({
      event: 'deployment_succeeded',
      wallet: `0x${'a'.repeat(40)}`,
      contract_address: `0x${'b'.repeat(40)}`,
      network: 'studionet',
      metadata: {
        source: 'secret source',
        prompt: 'private prompt',
        error: 'RPC URL with token',
        owner: 'someone',
        transaction_hash: `0x${'c'.repeat(64)}`,
        duration_ms: 12.5,
        nested: { private: 'value' },
      },
    })
    expect(event).toMatchObject({ contract_address: null, metadata: { duration_ms: 13 } })
    expect(JSON.stringify(event)).not.toMatch(/secret|private|token|someone/)
    expect(event).not.toHaveProperty('wallet_hash')
  })
  it('records route patterns and drops all query and fragment content', () => {
    expect(safeAnalyticsPath('/handoff?source=private&state=secret#token')).toBe('/handoff')
    expect(safeAnalyticsPath(`/interact/0x${'a'.repeat(40)}?network=studionet`)).toBe(
      '/interact/:address'
    )
    expect(safeAnalyticsPath('/builders/account')).toBe('/builders/:address')
    expect(safeAnalyticsPath('https://untrusted.example')).toBeNull()
  })
  it('enforces the event vocabulary, own-property network IDs, and bounded metrics', () => {
    expect(analyticsEvent({ event: 'invented_reward' })).toBeNull()
    expect(
      analyticsEvent({
        event: 'page_viewed',
        network: 'constructor',
        metadata: { duration_ms: Infinity, path: '/dashboard?secret=1' },
      })
    ).toMatchObject({ network: null, metadata: { path: '/dashboard' } })
  })
})
