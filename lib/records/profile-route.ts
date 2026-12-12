import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import { isAddress } from 'viem'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'
import { record } from '@/lib/genlayer/rpc'

export async function GET(_req: NextRequest, context: { params: Promise<{ wallet: string }> }) {
  const { wallet: supplied } = await context.params
  if (!isAddress(supplied))
    return NextResponse.json({ error: 'A valid deployer address is required.' }, { status: 400 })
  if (!isSupabaseConfigured())
    return NextResponse.json({ error: 'Deployment profiles are not configured.' }, { status: 503 })
  const wallet = supplied.toLowerCase(),
    db = getSupabaseAdmin()
  try {
    const [summary, contracts] = await Promise.all([
      db
        .from('confirmed_builder_reputation')
        .select(
          'wallet_address,display_name,reputation_score,contracts_verified,contracts_deployed,updated_at'
        )
        .eq('wallet_address', wallet)
        .maybeSingle(),
      db
        .from('catalog_deployments')
        .select(
          'id,address,network,source_matched,deployed_at,confirmed_at,environment_id,source_hash,compatibility,methods'
        )
        .eq('deployer_wallet', wallet)
        .order('confirmed_at', { ascending: false })
        .limit(100),
    ])
    if (summary.error || contracts.error) throw new Error('Profile unavailable')
    return NextResponse.json(
      {
        wallet,
        profile: summary.data ?? null,
        deployments: (contracts.data ?? []).map((item) => record(item)),
        coverage: 'Up to 100 confirmed deployment records in Shipyard',
        identityScope: 'Address records across environments; not verified universal identity',
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch {
    return NextResponse.json(
      { error: 'Deployment records for this address are temporarily unavailable.' },
      { status: 503 }
    )
  }
}
