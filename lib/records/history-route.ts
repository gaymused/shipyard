import 'server-only'
import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'
import { record } from '@/lib/genlayer/rpc'

export async function GET() {
  const session = await getSession()
  const headers = { 'Cache-Control': 'private, no-store' }
  if (!session?.address)
    return NextResponse.json(
      { signedIn: false, configured: isSupabaseConfigured(), deployments: [] },
      { headers }
    )
  if (!isSupabaseConfigured())
    return NextResponse.json(
      {
        signedIn: true,
        configured: false,
        deployments: [],
        error: 'Confirmed history is not configured.',
      },
      { status: 503, headers }
    )
  try {
    const { data, error } = await getSupabaseAdmin()
      .from('contract_deployments')
      .select(
        'id,address,deploy_tx,environment_id,source_hash,source_matched,deployed_at,confirmed_at,consensus_environments!inner(network,chain_id)'
      )
      .eq('deployer_wallet', session.address.toLowerCase())
      .order('confirmed_at', { ascending: false })
      .limit(200)
    if (error) throw new Error('History query failed')
    const deployments = (data ?? []).map((value) => {
      const item = record(value),
        environment = record(item.consensus_environments)
      return {
        id: item.id,
        address: item.address,
        txHash: item.deploy_tx,
        environmentId: item.environment_id,
        network: environment.network,
        chainId: environment.chain_id,
        sourceHash: item.source_hash,
        sourceMatched: item.source_matched,
        deployedAt: item.deployed_at ? Date.parse(String(item.deployed_at)) : null,
        confirmedAt: item.confirmed_at,
        evidence: 'finalized-successful',
      }
    })
    return NextResponse.json(
      {
        signedIn: true,
        configured: true,
        deployments,
        coverage:
          'Up to 200 confirmed deployment records for this address in Shipyard. Browser records and unconfirmed submissions are separate.',
      },
      { headers }
    )
  } catch {
    return NextResponse.json(
      {
        signedIn: true,
        configured: true,
        deployments: [],
        error: 'Confirmed deployment history is temporarily unavailable.',
      },
      { status: 503, headers }
    )
  }
}
