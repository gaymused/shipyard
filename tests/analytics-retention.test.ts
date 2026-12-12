import { describe, expect, it } from 'vitest'
import { retentionCutoff } from '@/lib/analytics/retention'
describe('explicit analytics retention policy', () => {
  it('preserves existing data while configuration is blank', () =>
    expect(retentionCutoff(undefined, new Date('2026-12-10T00:00:00Z'))).toBeNull())
  it('keeps at least the full recent event-analysis window and computes a UTC cutoff', () => {
    expect(retentionCutoff('90', new Date('2026-12-10T00:00:00Z'))).toBe('2026-09-11T00:00:00.000Z')
    for (const value of ['0', '30', '89', '3651', 'NaN', '90.5'])
      expect(() => retentionCutoff(value, new Date())).toThrow()
  })
})
