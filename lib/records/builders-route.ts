import 'server-only'
import { NextResponse } from 'next/server'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'

export type BuilderEntry = {
  wallet: string
  displayName: string | null
  reputation: number
  contractsVerified: number
  contractsDeployed: number
  forksReceived: number | null
  updatedAt: string | null
}
export async function GET() {
  if (!isSupabaseConfigured())
    return NextResponse.json({ error: 'Deployment profiles are not configured.' }, { status: 503 })
  try {
    const { data, error } = await getSupabaseAdmin()
      .from('confirmed_builder_reputation')
      .select(
        'wallet_address,display_name,reputation_score,contracts_verified,contracts_deployed,updated_at'
      )
      .order('contracts_verified', { ascending: false })
      .order('contracts_deployed', { ascending: false })
      .order('wallet_address')
      .limit(100)
    if (error) throw new Error('Profile evidence unavailable')
    const builders: BuilderEntry[] = (data ?? []).map((row) => ({
      wallet: row.wallet_address,
      displayName: row.display_name ?? null,
      reputation: row.reputation_score,
      contractsVerified: row.contracts_verified,
      contractsDeployed: row.contracts_deployed,
      forksReceived: null,
      updatedAt: row.updated_at ?? null,
    }))
    return NextResponse.json(builders, {
      headers: {
        'Cache-Control': 'no-store',
        'X-Coverage':
          'Up to 100 deployer addresses with confirmed Shipyard records; not universal identity verification',
      },
    })
  } catch {
    return NextResponse.json(
      { error: 'Deployment profiles are temporarily unavailable.' },
      { status: 503 }
    )
  }
}
