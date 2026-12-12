import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import { isAddress } from 'viem'
import { getSession } from '@/lib/auth/session'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'
import { rateLimit, getClientIp } from '@/lib/ratelimit'
import { readJsonBody, RequestError, safeRequestError } from '@/lib/server/http'
import { isNetworkId } from '@/lib/genlayer/networks'
import { createReadClient, checkedAddress } from '@/lib/genlayer/client'
import { checkedRuntimeSchema } from '@/lib/genlayer/validation'
import { inspectDeployment } from '@/lib/records/evidence'
import { parsePresentation, validatePresentationSchema } from './presentation'
import type { NetworkId } from '@/types'
import { readEnvironmentIdentity } from '@/lib/genlayer/environment'

const headers = { 'Cache-Control': 'no-store' }
function identity(network: unknown, address: unknown): { network: NetworkId; address: string } {
  if (
    !isNetworkId(network) ||
    network === 'localnet' ||
    typeof address !== 'string' ||
    !isAddress(address)
  )
    throw new RequestError(400, 'Choose a valid recorded hosted deployment.')
  return { network, address: address.toLowerCase() }
}
function environmentParameter(network: NetworkId, value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined
  if (typeof value !== 'string' || !new RegExp(`^${network}:0x[0-9a-f]{64}$`).test(value))
    throw new RequestError(400, 'Choose a valid deployment environment identity.')
  return value
}
async function deployment(network: NetworkId, address: string, environmentId: string) {
  const { data, error } = await getSupabaseAdmin()
    .from('contract_deployments')
    .select(
      'id,address,deploy_tx,deployer_wallet,environment_id,source_matched,source_hash,compatibility,deployed_at,confirmed_at,consensus_environments!inner(network)'
    )
    .eq('address', address)
    .eq('environment_id', environmentId)
    .eq('consensus_environments.network', network)
    .order('confirmed_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new Error('Recorded deployment unavailable')
  return data
}
export async function GET(req: NextRequest) {
  try {
    const { network, address } = identity(
      req.nextUrl.searchParams.get('network'),
      req.nextUrl.searchParams.get('address')
    )
    if (!isSupabaseConfigured())
      throw new RequestError(503, 'Application records are not configured.')
    const quota = await rateLimit(`application-read:${getClientIp(req)}`, 20, 60, {
      requireDurable: process.env.NODE_ENV === 'production'
    })
    if (!quota.allowed)
      throw new RequestError(
        quota.unavailable ? 503 : 429,
        'Application information is temporarily unavailable. Retry later.'
      )
    const environmentId =
      environmentParameter(network, req.nextUrl.searchParams.get('environmentId')) ??
      (await readEnvironmentIdentity(network))
    const found = await deployment(network, address, environmentId)
    if (!found) return NextResponse.json({ deployment: null, presentation: null }, { headers })
    const { data, error } = await getSupabaseAdmin()
      .from('deployment_presentations')
      .select('revision,publisher_wallet,presentation,created_at')
      .eq('deployment_id', found.id)
      .order('revision', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) throw new Error('Application information unavailable')
    return NextResponse.json(
      {
        deployment: {
          id: found.id,
          address,
          network,
          environmentId: found.environment_id,
          transactionId: found.deploy_tx,
          deployer: found.deployer_wallet,
          sourceMatched: found.source_matched === true,
          sourceHash: found.source_hash,
          compatibility: found.compatibility,
          deployedAt: found.deployed_at,
          confirmedAt: found.confirmed_at
        },
        presentation: data
          ? {
              revision: data.revision,
              publisher: data.publisher_wallet,
              updatedAt: data.created_at,
              presentation: parsePresentation(data.presentation)
            }
          : null
      },
      { headers }
    )
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
export async function PUT(req: NextRequest) {
  const session = await getSession()
  if (!session?.address)
    return NextResponse.json(
      { error: 'Sign in with the recorded deploying wallet before configuring this application.' },
      { status: 401, headers }
    )
  const limit = await rateLimit(
    `application-presentation:${session.address}:${getClientIp(req)}`,
    10,
    3600,
    { requireDurable: process.env.NODE_ENV === 'production' }
  )
  if (!limit.allowed)
    return NextResponse.json(
      {
        error: limit.unavailable
          ? 'Application publishing is temporarily unavailable.'
          : 'Too many application updates. Retry later.'
      },
      {
        status: limit.unavailable ? 503 : 429,
        headers: { ...headers, 'Retry-After': String(limit.retryAfter) }
      }
    )
  try {
    if (!isSupabaseConfigured())
      throw new RequestError(503, 'Application records are not configured.')
    const body = await readJsonBody(req, 49152)
    const { network, address } = identity(body.network, body.address)
    let presentation
    try {
      presentation = parsePresentation(body.presentation)
    } catch (cause) {
      throw new RequestError(
        400,
        cause instanceof Error ? cause.message : 'Application information is invalid.'
      )
    }
    if (
      !Number.isSafeInteger(body.expectedRevision) ||
      Number(body.expectedRevision) < 0 ||
      Number(body.expectedRevision) > 9999
    )
      throw new RequestError(400, 'Provide the current application revision before saving.')
    const environmentId =
      environmentParameter(network, body.environmentId) ?? (await readEnvironmentIdentity(network))
    const found = await deployment(network, address, environmentId)
    if (!found)
      throw new RequestError(
        404,
        'Record the confirmed deployment before configuring its application.'
      )
    if (found.deployer_wallet?.toLowerCase() !== session.address.toLowerCase())
      throw new RequestError(
        403,
        'Only the recorded deploying wallet can configure this application.'
      )
    const latest = await getSupabaseAdmin()
      .from('deployment_presentations')
      .select('revision')
      .eq('deployment_id', found.id)
      .order('revision', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (latest.error) throw new Error('Application revision unavailable')
    if ((latest.data?.revision ?? 0) !== body.expectedRevision)
      throw new RequestError(
        409,
        'Application information changed. Reload before saving your version.'
      )
    // The database repeats this comparison under a row lock after proof checks.
    // Reject an already-stale edit before making expensive runtime requests.
    const proof = await inspectDeployment(network, address, found.deploy_tx)
    if (
      proof.status !== 'confirmed' ||
      proof.environment.identity !== found.environment_id ||
      proof.evidence.sender !== session.address.toLowerCase()
    )
      throw new RequestError(
        409,
        'The current runtime did not confirm this deployment and publisher. Refresh its evidence before saving.'
      )
    const schema = checkedRuntimeSchema(
      await (await createReadClient(network)).getContractSchema(checkedAddress(address))
    )
    try {
      validatePresentationSchema(presentation, schema)
    } catch (cause) {
      throw new RequestError(
        400,
        cause instanceof Error ? cause.message : 'The actions do not match this runtime.'
      )
    }
    const { data, error } = await getSupabaseAdmin().rpc('publish_deployment_presentation', {
      p_deployment: found.id,
      p_publisher: session.address.toLowerCase(),
      p_expected_revision: body.expectedRevision,
      p_presentation: presentation
    })
    if (error) {
      if (error.code === '40001')
        throw new RequestError(
          409,
          'Application information changed. Reload before saving your version.'
        )
      if (error.code === '42501')
        throw new RequestError(403, 'Only the recorded deployer can configure this application.')
      throw new Error('Application update unavailable')
    }
    return NextResponse.json(
      {
        revision: data,
        publisher: session.address.toLowerCase(),
        presentation,
        scope:
          'Publisher-provided application information; receipt facts and runtime permissions remain independent.'
      },
      { headers }
    )
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
