import 'server-only'
import { getSupabaseAdmin } from '@/lib/supabase/server'

export function retentionCutoff(value: string | undefined, now: Date): string | null {
  if (!value?.trim()) return null
  if (!/^\d+$/.test(value) || Number(value) < 90 || Number(value) > 3650)
    throw new Error(
      'Analytics retention must be an explicit whole number from 90 through 3650 days.'
    )
  return new Date(now.getTime() - Number(value) * 86400000).toISOString()
}
export async function applyAnalyticsRetention(now = new Date()) {
  const cutoff = retentionCutoff(process.env.ANALYTICS_RETENTION_DAYS, now)
  if (!cutoff) return { configured: false, deleted: 0 }
  const db = getSupabaseAdmin()
  const batch = await db
    .from('analytics_events')
    .select('id')
    .lt('created_at', cutoff)
    .order('created_at', { ascending: true })
    .limit(100)
  if (batch.error) throw new Error('The analytics retention batch could not be read.')
  const ids = (batch.data ?? []).map((row) => row.id)
  if (!ids.length)
    return { configured: true, deleted: 0, cutoff, batchLimit: 100, backlogPossible: false }
  // The additional cutoff predicate protects against a record being updated
  // between the bounded selection and deletion. Chain and product records are
  // never part of this policy. Nothing runs while configuration is blank.
  const removed = await db
    .from('analytics_events')
    .delete()
    .in('id', ids)
    .lt('created_at', cutoff)
    .select('id')
  if (removed.error) throw new Error('The analytics retention batch could not complete.')
  return {
    configured: true,
    deleted: removed.data?.length ?? 0,
    cutoff,
    batchLimit: 100,
    backlogPossible: ids.length === 100,
  }
}
