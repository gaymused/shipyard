import { beforeEach, describe, expect, it, vi } from 'vitest'
const state = vi.hoisted(() => ({
  active: 0,
  peak: 0,
  rows: [] as { id: number; network: 'studionet'; address: string; deploy_tx: string }[],
  stored: [] as number[],
}))
vi.mock('@/lib/supabase/server', () => ({
  getSupabaseAdmin: () => ({
    from: () => {
      const q = {
        select: () => q,
        eq: () => q,
        lt: () => q,
        lte: () => q,
        order: () => q,
        limit: async () => ({ data: state.rows, error: null }),
      }
      return q
    },
    rpc: async (_name: string, args: { p_id: number }) => {
      state.stored.push(args.p_id)
      return { error: args.p_id === 2 ? { message: 'unavailable' } : null }
    },
  }),
}))
vi.mock('@/lib/records/evidence', () => ({
  inspectDeployment: async () => {
    state.active++
    state.peak = Math.max(state.peak, state.active)
    await new Promise((resolve) => setTimeout(resolve, 5))
    state.active--
    return { status: 'pending', reason: 'Evidence not available' }
  },
}))
vi.mock('@/lib/records/store', () => ({ storeConfirmedDeployment: vi.fn() }))
import { reconcilePending } from '@/lib/records/admission'
describe('bounded reconciliation batches', () => {
  beforeEach(() => {
    state.active = 0
    state.peak = 0
    state.stored = []
    state.rows = Array.from({ length: 9 }, (_, i) => ({
      id: i + 1,
      network: 'studionet',
      address: '0x' + 'a'.repeat(40),
      deploy_tx: '0x' + 'b'.repeat(64),
    }))
  })
  it('bounds concurrent readers and preserves unrelated observations after one storage failure', async () => {
    expect(await reconcilePending(20)).toEqual({
      examined: 9,
      confirmed: 0,
      rejected: 0,
      pending: 8,
      errors: 1,
    })
    expect(state.peak).toBe(4)
    expect(state.stored).toHaveLength(9)
  })
  it('rejects invalid limits before querying', async () => {
    for (const limit of [0, -1, 51, NaN, 1.2])
      await expect(reconcilePending(limit)).rejects.toThrow(/batch size/)
    expect(state.stored).toHaveLength(0)
  })
})
