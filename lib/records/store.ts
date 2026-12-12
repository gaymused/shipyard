import 'server-only'
import { getSupabaseAdmin } from '@/lib/supabase/server'
import type { EvidenceResult } from './evidence'

export async function storeConfirmedDeployment(
  result: Extract<EvidenceResult, { status: 'confirmed' }>
): Promise<string> {
  const db = getSupabaseAdmin()
  const { error: environmentError } = await db
    .from('consensus_environments')
    .upsert(result.environment, { onConflict: 'identity', ignoreDuplicates: true })
  if (environmentError) throw new Error('The environment evidence could not be stored.')
  const { data, error } = await db.rpc('record_deployment_evidence', {
    p_evidence: result.evidence,
  })
  if (error || typeof data !== 'string')
    throw new Error('The confirmed deployment could not be stored.')
  return data
}
