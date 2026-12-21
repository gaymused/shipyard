import { NextResponse } from 'next/server'
import { sha256, toHex } from 'viem'
import { getSession } from '@/lib/auth/session'
import { isAdminWalletSession } from '@/lib/auth/admin'
import { readJsonBody } from '@/lib/server/http'
import { requestOrigin } from '@/lib/server/origin'
import { getRedis } from '@/lib/redis'
import { rateLimit, getClientIp } from '@/lib/ratelimit'
import { publicFaucetReservations } from '@/lib/faucets/public-reservations'
import type { PublicFaucetPolicy } from '@/lib/faucets/public-policy'

export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'no-store' }
  if (request.headers.get('origin') !== requestOrigin(request)) return NextResponse.json({ error: 'Invalid origin.' }, { status: 403, headers })
  // This route's media contract does not depend on the shared host body reader.
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(request.headers.get('content-type')?.trim() ?? ''))
    return NextResponse.json({ error: 'Use application/json with UTF-8 encoding.' }, { status: 415, headers })
  try {
    const session = await getSession()
    if (session?.verification !== 'eoa' || !isAdminWalletSession(session)) return NextResponse.json({ error: 'Operator authentication required.' }, { status: 403, headers })
    const quota = await rateLimit(`faucet-admin:${getClientIp(request)}`, 6, 60, { requireDurable: true })
    if (!quota.allowed) throw new Error()
    const body = await readJsonBody(request, 4096) as { policy?: PublicFaucetPolicy; paused?: boolean }
    if (Object.keys(body).some(key => !['policy', 'paused'].includes(key)) || !body.policy || body.paused !== true)
      return NextResponse.json({ error: 'Only paused policy updates are currently available.' }, { status: 400, headers })
    const redis = getRedis()
    if (!redis) throw new Error()
    const service = publicFaucetReservations(redis, { authorizeApplicant: async () => null,
      authorizeOperator: async () => {
        const current = await getSession()
        return current?.verification === 'eoa' && current.address === session.address && isAdminWalletSession(current)
          ? sha256(toHex(`faucet-operator:${current.address.toLowerCase()}`)) : null
      }, executionQualified: async () => false })
    if (!await service.configure(null, body.policy, true)) throw new Error()
    return NextResponse.json({ updated: true, paused: true }, { headers })
  } catch { return NextResponse.json({ error: 'Faucet configuration could not be confirmed.' }, { status: 503, headers }) }
}
