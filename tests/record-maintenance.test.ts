import { beforeEach, describe, expect, it, vi } from 'vitest'
const state = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  upserts: [] as unknown[],
  error: null as unknown,
}))
vi.mock('@/lib/supabase/server', () => ({
  getSupabaseAdmin: () => ({
    from: (table: string) => {
      if (table === 'contracts') {
        const query = {
          select: () => query,
          order: () => query,
          gt: () => query,
          limit: () => Promise.resolve({ data: state.rows, error: state.error }),
        }
        return query
      }
      return {
        upsert: async (value: unknown, options: unknown) => {
          state.upserts.push({ value, options })
          return { error: null }
        },
      }
    },
  }),
}))
import { queueLegacyDeployments } from '@/lib/records/maintenance'
describe('legacy references remain unproven during backfill', () => {
  beforeEach(() => {
    state.rows = []
    state.upserts = []
    state.error = null
  })
  it('queues only valid full environment/address/transaction identities and ignores legacy proof flags', async () => {
    const valid = {
      id: 'record',
      network: 'studionet',
      address: `0x${'a'.repeat(40)}`,
      deploy_tx: `0x${'b'.repeat(64)}`,
      is_verified: true,
      reputation_score: 999999,
    }
    state.rows = [
      valid,
      valid,
      { ...valid, network: 'constructor' },
      { ...valid, deploy_tx: null },
      { ...valid, network: 'localnet' },
    ]
    const result = await queueLegacyDeployments()
    expect(result).toMatchObject({ scanned: 5, eligible: 1 })
    expect(state.upserts).toEqual([
      {
        value: [{ network: 'studionet', address: valid.address, deploy_tx: valid.deploy_tx }],
        options: { onConflict: 'network,address,deploy_tx', ignoreDuplicates: true },
      },
    ])
    expect(result.proof).toContain('none')
  })
  it('fails safely on invalid cursors and unavailable legacy storage', async () => {
    await expect(queueLegacyDeployments('not-a-cursor')).rejects.toThrow(/cursor/)
    state.error = { message: 'private details' }
    await expect(queueLegacyDeployments()).rejects.toThrow(
      'Legacy deployment references could not be scanned.'
    )
  })
})
