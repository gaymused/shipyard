import 'server-only'
import { getSupabaseAdmin } from '@/lib/supabase/server'
import { isAddress } from 'viem'
import { isNetworkId } from '@/lib/genlayer/networks'

export async function queueLegacyDeployments(after?: string) {
  if (after && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(after))
    throw new Error('The legacy scan cursor is invalid.')
  const db = getSupabaseAdmin()
  let query = db
    .from('contracts')
    .select('id,address,network,deploy_tx')
    .order('id', { ascending: true })
    .limit(200)
  if (after) query = query.gt('id', after)
  const { data, error } = await query
  if (error) throw new Error('Legacy deployment references could not be scanned.')
  const rows = (data ?? []).filter(
    (row) =>
      typeof row.address === 'string' &&
      isAddress(row.address) &&
      isNetworkId(row.network) &&
      row.network !== 'localnet' &&
      typeof row.deploy_tx === 'string' &&
      /^0x[0-9a-f]{64}$/i.test(row.deploy_tx)
  )
  const seen = new Set<string>()
  const submissions = rows.flatMap((row) => {
    const item = {
      network: row.network,
      address: row.address.toLowerCase(),
      deploy_tx: row.deploy_tx.toLowerCase(),
    }
    const key = JSON.stringify(item)
    if (seen.has(key)) return []
    seen.add(key)
    return [item]
  })
  if (submissions.length) {
    const queued = await db
      .from('deployment_submissions')
      .upsert(submissions, { onConflict: 'network,address,deploy_tx', ignoreDuplicates: true })
    if (queued.error) throw new Error('Legacy references could not be queued for evidence checks.')
  }
  return {
    scanned: data?.length ?? 0,
    eligible: submissions.length,
    nextCursor: data?.length === 200 ? data[data.length - 1].id : null,
    proof: 'none; queued references require independent finalized receipt evidence',
  }
}
