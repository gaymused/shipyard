import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
import { workspaceId } from '@/lib/workspaces/input'
import { isNetworkId, NETWORKS } from '@/lib/genlayer/networks'
import { RequestError, safeRequestError } from '@/lib/server/http'
import { inspectContractRewards } from '@/lib/records/contract-rewards'
const headers = { 'Cache-Control': 'no-store' }
export async function GET(req: NextRequest) {
  try {
    const deployment = workspaceId(req.nextUrl.searchParams.get('deploymentId'))
    if (!isSupabaseConfigured())
      throw new RequestError(503, 'Deployment records are not configured.')
    const quota = await rateLimit(`contract-rewards:${getClientIp(req)}`, 6, 60, {
      requireDurable: process.env.NODE_ENV === 'production'
    })
    if (!quota.allowed)
      throw new RequestError(
        quota.unavailable ? 503 : 429,
        'Reward inspections are temporarily limited. Retry later.'
      )
    const stored = await getSupabaseAdmin()
      .from('contract_deployments')
      .select('address,environment_id,consensus_environments!inner(network)')
      .eq('id', deployment)
      .maybeSingle()
    if (stored.error) throw new Error('Deployment unavailable')
    if (!stored.data) throw new RequestError(404, 'Choose an exact recorded deployment.')
    const environment = stored.data.consensus_environments as unknown as { network: string },
      network = environment.network
    if (!isNetworkId(network) || !NETWORKS[network].writeEnabled)
      throw new RequestError(
        409,
        'This environment has no qualified current runtime for reward inspection.'
      )
    return NextResponse.json(
      await inspectContractRewards({
        network,
        address: stored.data.address,
        environmentId: stored.data.environment_id
      }),
      { headers }
    )
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
