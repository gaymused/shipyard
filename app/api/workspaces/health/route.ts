import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase/server'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
import { RequestError, safeRequestError } from '@/lib/server/http'
import { isNetworkId } from '@/lib/genlayer/networks'
import { workspaceId } from '@/lib/workspaces/input'
import {
  authorizeWorkspace,
  privateWorkspaceHeaders as headers,
  workspaceDatabaseError
} from '@/lib/workspaces/authorize'
import { inspectDeploymentHealth } from '@/lib/workspaces/deployment-health'

export async function GET(req: NextRequest) {
  try {
    const actor = await authorizeWorkspace(req, false, 'health'),
      workspace = workspaceId(req.nextUrl.searchParams.get('workspaceId')),
      release = workspaceId(req.nextUrl.searchParams.get('releaseId'))
    const quota = await rateLimit(`workspace-health-probes:${actor}:${getClientIp(req)}`, 6, 60, {
      requireDurable: process.env.NODE_ENV === 'production'
    })
    if (!quota.allowed)
      throw new RequestError(
        quota.unavailable ? 503 : 429,
        'Deployment checks are temporarily limited. Retry later.'
      )
    const db = getSupabaseAdmin(),
      current = await db.rpc('read_wallet_workspace', { p_workspace: workspace, p_actor: actor })
    workspaceDatabaseError(current.error)
    const record = current.data.releases.find((item: { id: string }) => item.id === release)
    if (!record)
      throw new RequestError(
        404,
        'Choose one of this workspace’s recent releases for a current deployment check.'
      )
    const target = record.manifest.deployment
    if (!isNetworkId(target.network))
      throw new RequestError(400, 'This release has no supported network identity.')
    const deployment = await db
      .from('contract_deployments')
      .select('schema,source_hash')
      .eq('id', target.id)
      .eq('environment_id', target.environmentId)
      .maybeSingle()
    if (deployment.error || !deployment.data) throw new Error('Recorded deployment unavailable')
    const result = await inspectDeploymentHealth({
      network: target.network,
      environmentId: target.environmentId,
      address: target.address,
      sourceHash: deployment.data.source_hash,
      schema: deployment.data.schema
    })
    return NextResponse.json(
      {
        ...result,
        releaseId: release,
        scope:
          'Manual point-in-time checks of current environment identity, exact source bytes and runtime schema against this recorded release. No transaction is sent. A match is not security review, uptime monitoring or behavior certification.'
      },
      { headers }
    )
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
