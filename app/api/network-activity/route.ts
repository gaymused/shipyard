import { NextRequest, NextResponse } from 'next/server'
import { ACTIVITY_CHAIN, readNetworkActivity, type NetworkActivity } from '@/lib/genlayer/network-activity'
import { getClientIp, rateLimit } from '@/lib/ratelimit'

let cached: { until: number; value: NetworkActivity } | undefined
let pending: Promise<NetworkActivity> | undefined

export async function GET(request: NextRequest) {
  const network = request.nextUrl.searchParams.get('network') ?? ACTIVITY_CHAIN.id
  const noCache = { 'Cache-Control': 'no-store' }
  if (network !== ACTIVITY_CHAIN.id) return NextResponse.json({ error: 'Activity is available for the shared GenLayer testnet chain.' }, { status: 400, headers: noCache })
  const quota = await rateLimit(`network-activity:${getClientIp(request)}`, 30, 60)
  if (!quota.allowed) return NextResponse.json({ error: 'Activity requests are temporarily limited.' }, { status: 429, headers: { ...noCache, 'Retry-After': String(quota.retryAfter) } })
  try {
    if (!cached || cached.until <= Date.now()) {
      pending ??= readNetworkActivity().then(value => {
        cached = { value, until: Date.now() + 30000 }
        return value
      }).finally(() => { pending = undefined })
      await pending
    }
    return NextResponse.json(cached!.value, { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=30' } })
  } catch {
    return NextResponse.json({ error: 'Live network activity is temporarily unavailable. Retry shortly.' }, { status: 503, headers: noCache })
  }
}
