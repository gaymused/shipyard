import 'server-only'
import { NextResponse } from 'next/server'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'
import { record } from '@/lib/genlayer/rpc'
import type { ActivityItem } from '@/lib/activity/feed'

export async function GET() {
  if (!isSupabaseConfigured())
    return NextResponse.json(
      { items: [], error: 'Confirmed activity is not configured.' },
      { status: 503 }
    )
  try {
    const { data, error } = await getSupabaseAdmin()
      .from('catalog_deployments')
      .select('id,address,network,deployer_wallet,confirmed_at,environment_id')
      .order('confirmed_at', { ascending: false })
      .limit(25)
    if (error) throw new Error('Activity query failed')
    const items: ActivityItem[] = (data ?? []).map((value) => {
      const item = record(value)
      return {
        kind: 'deployed',
        address: String(item.address),
        contractName: null,
        network: String(item.network),
        at: String(item.confirmed_at),
        builder: String(item.deployer_wallet),
        environmentId: String(item.environment_id),
        deploymentId: String(item.id),
        timeScope: 'recorded',
      }
    })
    return NextResponse.json(
      {
        items,
        coverage:
          'The latest 25 finalized successful deployments recorded by Shipyard. Times describe record confirmation, not necessarily deployment time.',
      },
      { headers: { 'Cache-Control': 'public, max-age=30' } }
    )
  } catch {
    return NextResponse.json(
      { items: [], error: 'Confirmed activity is temporarily unavailable.' },
      { status: 503 }
    )
  }
}
