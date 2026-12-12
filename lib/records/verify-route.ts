import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import { isAddress } from 'viem'
import { getSession } from '@/lib/auth/session'
import { isNetworkId } from '@/lib/genlayer/networks'
import { checkedHash } from '@/lib/genlayer/client'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'
import { readJsonBody, safeRequestError } from '@/lib/server/http'
import { record } from '@/lib/genlayer/rpc'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
import { exactSourceHash, inspectDeployment } from './evidence'
import { storeConfirmedDeployment } from './store'

function one(value: unknown) {
  return record(Array.isArray(value) ? value[0] : value)
}
export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get('address'),
    network = req.nextUrl.searchParams.get('network')
  if (!address || !isAddress(address) || !isNetworkId(network) || network === 'localnet')
    return NextResponse.json(
      { error: 'A valid hosted environment and contract address are required.' },
      { status: 400 }
    )
  const requestedEnvironment = req.nextUrl.searchParams.get('environmentId')
  if (requestedEnvironment && !new RegExp(`^${network}:0x[0-9a-f]{64}$`).test(requestedEnvironment))
    return NextResponse.json(
      { error: 'Choose a valid recorded environment identity.' },
      { status: 400 }
    )
  if (!isSupabaseConfigured())
    return NextResponse.json(
      {
        error: 'Source evidence is not configured.',
        verified: false,
        source: null,
        deployer: null
      },
      { status: 503 }
    )
  try {
    let query = getSupabaseAdmin()
      .from('contract_deployments')
      .select(
        'id,source_matched,deployer_wallet,environment_id,compatibility,source_provenance,source_hash,consensus_environments!inner(network),source_releases!contract_deployments_source_hash_fkey(source)'
      )
      .eq('address', address.toLowerCase())
      .eq('consensus_environments.network', network)
    if (requestedEnvironment) query = query.eq('environment_id', requestedEnvironment)
    const { data, error } = await query
      .order('confirmed_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) throw new Error('Source evidence unavailable')
    if (!data)
      return NextResponse.json(
        { verified: false, deployer: null, source: null, evidence: 'not-recorded' },
        { headers: { 'Cache-Control': 'no-store' } }
      )
    return NextResponse.json(
      {
        verified: data.source_matched === true,
        deployer: data.deployer_wallet,
        source: one(data.source_releases).source ?? null,
        deploymentId: data.id,
        environmentId: data.environment_id,
        sourceHash: data.source_hash,
        sourceProvenance: data.source_provenance,
        sourceMatchScope: 'recorded-deployment',
        compatibility: data.compatibility,
        evidence: 'successful-finalized-deployment'
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch {
    return NextResponse.json(
      {
        error: 'Source evidence is temporarily unavailable.',
        verified: false,
        source: null,
        deployer: null
      },
      { status: 503 }
    )
  }
}

export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session?.address)
    return NextResponse.json({ error: 'Sign in before matching source.' }, { status: 401 })
  if (!isSupabaseConfigured())
    return NextResponse.json({ error: 'Source evidence is not configured.' }, { status: 503 })
  const limit = await rateLimit(`source-match:${session.address}:${getClientIp(req)}`, 10, 3600, {
    requireDurable: process.env.NODE_ENV === 'production'
  })
  if (!limit.allowed)
    return NextResponse.json(
      {
        error: limit.unavailable
          ? 'Source matching is temporarily unavailable.'
          : 'Too many source matching requests.'
      },
      {
        status: limit.unavailable ? 503 : 429,
        headers: { 'Retry-After': String(limit.retryAfter) }
      }
    )
  try {
    const body = await readJsonBody(req, 196_608)
    if (
      typeof body.address !== 'string' ||
      !isAddress(body.address) ||
      !isNetworkId(body.network) ||
      body.network === 'localnet' ||
      typeof body.source !== 'string' ||
      !body.source ||
      new TextEncoder().encode(body.source).byteLength > 131_072
    )
      return NextResponse.json(
        { error: 'A valid hosted environment, address, and bounded source are required.' },
        { status: 400 }
      )
    const address = body.address.toLowerCase(),
      network = body.network
    const expectedEnvironment = body.environmentId
    if (
      expectedEnvironment !== undefined &&
      (typeof expectedEnvironment !== 'string' ||
        !new RegExp(`^${network}:0x[0-9a-f]{64}$`).test(expectedEnvironment))
    )
      return NextResponse.json(
        { error: 'Provide the exact recorded environment identity.' },
        { status: 400 }
      )
    let hash = typeof body.deployTx === 'string' ? body.deployTx : undefined
    if (!hash) {
      let lookup = getSupabaseAdmin()
        .from('contract_deployments')
        .select('deploy_tx,consensus_environments!inner(network)')
        .eq('address', address)
        .eq('consensus_environments.network', network)
      if (expectedEnvironment) lookup = lookup.eq('environment_id', expectedEnvironment)
      const { data } = await lookup
        .order('confirmed_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      hash = data?.deploy_tx
    }
    if (!hash)
      return NextResponse.json(
        {
          error:
            'Provide the deployment transaction ID so execution and deployer evidence can be checked.'
        },
        { status: 400 }
      )
    try {
      hash = checkedHash(hash)
    } catch {
      return NextResponse.json(
        { error: 'The deployment transaction ID is invalid.' },
        { status: 400 }
      )
    }
    const result = await inspectDeployment(network, address, hash)
    if (result.status !== 'confirmed')
      return NextResponse.json(
        { error: result.reason, verified: false },
        { status: result.status === 'pending' ? 503 : 422 }
      )
    if (expectedEnvironment && result.environment.identity !== expectedEnvironment)
      return NextResponse.json(
        {
          error:
            'This deployment belongs to a different environment identity. Refresh the original request before matching source.',
          verified: false
        },
        { status: 409 }
      )
    if (!result.evidence.source)
      return NextResponse.json(
        {
          error:
            'The SDK did not expose the original deployment source. No source match can be established.',
          verified: false
        },
        { status: 422 }
      )
    if ((await exactSourceHash(body.source)) !== (await exactSourceHash(result.evidence.source)))
      return NextResponse.json(
        {
          error: 'The submitted bytes do not match the original deployment source.',
          verified: false
        },
        { status: 422 }
      )
    const id = await storeConfirmedDeployment(result)
    const { error } = await getSupabaseAdmin().rpc('match_deployed_source', {
      p_deployment: id,
      p_source: body.source
    })
    if (error) throw new Error('Source identity could not be stored')
    return NextResponse.json({
      success: true,
      verified: true,
      attributed:
        result.evidence.sender === session.address.toLowerCase() &&
        (session.verification === 'eoa' || session.chainId === result.environment.chain_id),
      deploymentId: id,
      sourceMatchScope: 'recorded-deployment'
    })
  } catch (cause) {
    const failure = safeRequestError(cause)
    return NextResponse.json({ error: failure.error }, { status: failure.status })
  }
}
