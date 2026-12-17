import { NextRequest, NextResponse } from 'next/server'
import { getPublicLegacyNetworks, getPublicNetworkCatalog, isNetworkId } from '@/lib/genlayer/networks'
import { verifyNetwork } from '@/lib/genlayer/capabilities'
import { rateLimit, getClientIp } from '@/lib/ratelimit'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' }
export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS })
}
export async function GET(request: NextRequest) {
  const check = request.nextUrl.searchParams.get('check')
  if (!check)
    return NextResponse.json({ sdkVersion: '2.2.0', networks: getPublicLegacyNetworks(), catalog: getPublicNetworkCatalog() }, { headers: CORS })
  if (!isNetworkId(check))
    return NextResponse.json({ error: 'Unknown environment.' }, { status: 400, headers: CORS })
  if (check === 'localnet')
    return NextResponse.json(
      { error: 'Check Localnet from the browser on the computer running Studio.' },
      { status: 400, headers: CORS }
    )
  const limit = await rateLimit(`network-check:${getClientIp(request)}`, 20, 60, { requireDurable: true })
  if (!limit.allowed)
    return NextResponse.json(
      { error: 'Too many compatibility checks.' },
      { status: limit.unavailable ? 503 : 429, headers: { ...CORS, 'Retry-After': String(limit.retryAfter) } }
    )
  try {
    return NextResponse.json(await verifyNetwork(check, request.signal), {
      headers: { ...CORS, 'Cache-Control': 'no-store' },
    })
  } catch {
    return NextResponse.json(
      {
        ready: false,
        error: 'Compatibility could not be verified. Retry when the endpoint is available.',
      },
      { status: 503, headers: { ...CORS, 'Cache-Control': 'no-store' } }
    )
  }
}
