import { NextResponse } from 'next/server'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
import { authenticatedFaucetApplicant, publicFaucetReadService } from '@/lib/faucets/public-service'

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'no-store' }
  try {
    const quota = await rateLimit(`faucet-history:${getClientIp(request)}`, 6, 60, { requireDurable: true })
    if (!quota.allowed) return NextResponse.json({ error: 'History unavailable.' }, { status: quota.unavailable ? 503 : 429, headers })
    if (!await authenticatedFaucetApplicant()) return NextResponse.json({ error: 'GitHub and wallet authentication required.' }, { status: 401, headers })
    const service = publicFaucetReadService()
    if (!service) throw new Error()
    return NextResponse.json(await service.personalHistory(null), { headers })
  } catch { return NextResponse.json({ error: 'Claim history is unavailable.' }, { status: 503, headers }) }
}
