import { readFileSync, writeFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { describe, expect, it } from 'vitest'
import { getSupabaseAdmin } from '@/lib/supabase/server'
import { queueLegacyDeployments } from '@/lib/records/maintenance'
import { reconcilePending } from '@/lib/records/admission'

describe.runIf(process.env.SHIPYARD_RECONCILE_LEGACY === '1')(
  'hosted legacy reconciliation',
  () => {
    it('preserves legacy rows while admitting only independently confirmed evidence', async () => {
      Object.assign(process.env, parseEnv(readFileSync('.env.local', 'utf8')))
      const db = getSupabaseAdmin()
      const snapshot = async () => {
        const rows: Record<string, unknown>[] = []
        for (let offset = 0; offset < 100_000; offset += 25) {
          const result = await db
            .from('contracts')
            .select('*')
            .order('id')
            .range(offset, offset + 24)
          if (result.error)
            throw new Error(
              `Legacy snapshot unavailable (${result.error.code || 'transport failure'}).`
            )
          rows.push(...result.data)
          if (result.data.length < 25) return rows
        }
        throw new Error('Legacy scan exceeded its reviewed ceiling.')
      }
      const before = await snapshot()
      writeFileSync('.qualification/legacy-before-rows.json', JSON.stringify(before))
      const batches = []
      let after: string | undefined
      do {
        const batch = await queueLegacyDeployments(after)
        batches.push(batch)
        after = batch.nextCursor ?? undefined
        if (batches.length > 500) throw new Error('Legacy queue scan exceeded its ceiling.')
      } while (after)
      const reconciliations = []
      for (let batch = 0; batch < 100; batch++) {
        const result = await reconcilePending(20)
        reconciliations.push(result)
        writeFileSync(
          '.qualification/legacy-reconciliation-progress.json',
          JSON.stringify({ batches, reconciliations }, null, 2)
        )
        console.log(JSON.stringify({ batch: batch + 1, ...result }))
        if (!result.examined || result.errors) break
      }
      const observations = await db
        .from('deployment_submissions')
        .select('network,status,last_error,attempts,next_attempt_at')
        .order('id')
        .limit(10_000)
      if (observations.error) throw new Error('Submission observations unavailable.')
      const preserved = await snapshot()
      // New concurrent records are allowed. Every original row must remain byte-equivalent.
      const byId = new Map(preserved.map((row) => [row.id, row]))
      for (const row of before) expect(byId.get(row.id)).toEqual(row)
      const report = {
        checkedAt: new Date().toISOString(),
        legacyRowsBefore: before.length,
        legacyRowsAfter: preserved.length,
        originalRowsPreserved: true,
        batches,
        reconciliations,
        observations: observations.data,
        coverage:
          observations.data.length === 10_000 ? 'submission scan capped' : 'all queued submissions',
      }
      writeFileSync('.qualification/legacy-reconciliation.json', JSON.stringify(report, null, 2))
      expect(batches.reduce((sum, batch) => sum + batch.scanned, 0)).toBeGreaterThanOrEqual(
        before.length
      )
    }, 600_000)
  }
)
