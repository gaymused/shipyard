import { requestOrigin } from '@/lib/server/origin'
import { NextRequest, NextResponse } from 'next/server'
import { generateSiweNonce } from 'viem/siwe'
import { NONCE_COOKIE, nonceCookieOptions } from '@/lib/auth/session'
import { issueNonce } from '@/lib/auth/nonces'
import { rateLimit, getClientIp } from '@/lib/ratelimit'

// Must run per-request: a static/cached nonce would be identical for everyone and
// break replay protection.
export const dynamic = 'force-dynamic'

// Issues a single-use SIWE nonce. Stored in an httpOnly cookie so the verify
// step can confirm the signed message used the nonce we issued (replay protection).
export async function GET(req: NextRequest) {
  const limit = await rateLimit(`sign-in-challenge:${getClientIp(req)}`, 15, 60, { requireDurable: process.env.NODE_ENV === 'production' })
  if (!limit.allowed) return NextResponse.json({ error: limit.unavailable ? 'Sign-in challenges are temporarily unavailable.' : 'Too many sign-in attempts. Retry later.' }, { status: limit.unavailable ? 503 : 429, headers: { 'Retry-After': String(limit.retryAfter) } })
  const nonce = generateSiweNonce()
  try { await issueNonce(nonce, requestOrigin(req)) }
  catch { return NextResponse.json({ error: 'Sign-in challenges are temporarily unavailable.' }, { status: 503 }) }
  const res = NextResponse.json({ nonce })
  res.cookies.set(NONCE_COOKIE, nonce, nonceCookieOptions)
  res.headers.set('Cache-Control', 'no-store')
  return res
}
