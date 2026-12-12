import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'
import { isNetworkId } from '@/lib/genlayer/networks'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
const headers = { 'Cache-Control': 'no-store' }
export async function GET(req: NextRequest) {
  const network = req.nextUrl.searchParams.get('network')
  if (!isNetworkId(network) || network === 'localnet')
    return NextResponse.json({ error: 'Choose a hosted environment.' }, { status: 400, headers })
  if (!isSupabaseConfigured())
    return NextResponse.json(
      { error: 'Index coverage is not configured.' },
      { status: 503, headers }
    )
  const quota = await rateLimit(`index-coverage:${getClientIp(req)}`, 60, 60)
  if (!quota.allowed)
    return NextResponse.json(
      { error: 'Coverage requests are temporarily limited.' },
      { status: 429, headers }
    )
  try {
    const result = await getSupabaseAdmin().rpc('read_address_index_coverage', {
      p_network: network
    })
    if (result.error) throw new Error('Coverage unavailable')
    return NextResponse.json(
      { ...result.data, network, checkedAt: new Date().toISOString() },
      { headers }
    )
  } catch {
    return NextResponse.json(
      { error: 'Index coverage is temporarily unavailable.' },
      { status: 503, headers }
    )
  }
}
