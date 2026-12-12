import 'server-only'
import { getSupabaseAdmin } from '@/lib/supabase/server'
import { inspectDeployment } from './evidence'
import { storeConfirmedDeployment } from './store'
import type { NetworkId } from '@/types'

export async function reconcileSubmission(submission: {
  id: number
  network: NetworkId
  address: string
  deploy_tx: string
}) {
  const result = await inspectDeployment(
    submission.network,
    submission.address,
    submission.deploy_tx
  )
  const deploymentId =
    result.status === 'confirmed' ? await storeConfirmedDeployment(result) : undefined
  const { error } = await getSupabaseAdmin().rpc('finish_deployment_submission', {
    p_id: submission.id,
    p_status: result.status,
    p_reason: result.status === 'confirmed' ? null : result.reason,
  })
  if (error) throw new Error('The submission observation could not be stored.')
  return {
    status: result.status,
    deploymentId,
    reason: result.status === 'confirmed' ? undefined : result.reason,
  }
}
export async function reconcilePending(
  limit = 20
): Promise<{
  examined: number
  confirmed: number
  rejected: number
  pending: number
  errors: number
}> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50)
    throw new Error('Choose a reconciliation batch size between 1 and 50.')
  const db = getSupabaseAdmin()
  const { data, error } = await db
    .from('deployment_submissions')
    .select('id,network,address,deploy_tx')
    .eq('status', 'pending')
    .lt('attempts', 10)
    .lte('next_attempt_at', new Date().toISOString())
    .order('next_attempt_at')
    .limit(limit)
  if (error) throw new Error('Pending submissions could not be loaded.')
  const outcomes = { examined: data?.length ?? 0, confirmed: 0, rejected: 0, pending: 0, errors: 0 }
  const rows = data ?? []
  // A small fixed concurrency ceiling bounds RPC pressure and avoids one slow
  // environment serializing every other observation. SQL admission is idempotent.
  for (let offset = 0; offset < rows.length; offset += 4) {
    await Promise.all(
      rows.slice(offset, offset + 4).map(async (row) => {
        try {
          const result = await reconcileSubmission(
            row as { id: number; network: NetworkId; address: string; deploy_tx: string }
          )
          outcomes[result.status]++
        } catch {
          // A failed storage request must not abort unrelated evidence checks.
          // Do not synthesize a terminal status or expose provider diagnostics.
          outcomes.errors++
        }
      })
    )
  }
  return outcomes
}
