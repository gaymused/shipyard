import { NextRequest, NextResponse } from 'next/server'
import { FAUCET_GITHUB_COOKIE, readFaucetGithubSession, revokeFaucetGithubSession, faucetGithubOrigin } from '@/lib/faucets/github-identity'
import { requestOrigin } from '@/lib/server/origin'
import { getClientIp, rateLimit } from '@/lib/ratelimit'

const headers = { 'Cache-Control': 'no-store' }
export async function GET(request: NextRequest) {
  const client = await rateLimit(`faucet-oauth-session:${getClientIp(request)}`, 12, 60, { requireDurable: true })
  const quota = client.allowed ? await rateLimit('faucet-oauth-session:global', 120, 60, { requireDurable: true }) : client
  if (!quota.allowed) return NextResponse.json({ error: 'Session service unavailable.' },
    { status: quota.unavailable ? 503 : 429, headers: { ...headers, 'Retry-After': String(quota.retryAfter) } })
  const token = request.cookies.get(FAUCET_GITHUB_COOKIE)?.value
  const identity = token ? await readFaucetGithubSession(token) : null
  return NextResponse.json({ authenticated: identity !== null }, { headers })
}
export async function POST(request: NextRequest) {
  try {
    if (request.headers.get('origin') !== requestOrigin(request) || requestOrigin(request) !== faucetGithubOrigin()) return NextResponse.json({ error: 'Invalid origin.' }, { status: 403, headers })
    const token = request.cookies.get(FAUCET_GITHUB_COOKIE)?.value
    if (token) await revokeFaucetGithubSession(token)
    const response = NextResponse.json({ authenticated: false }, { headers })
    response.cookies.set(FAUCET_GITHUB_COOKIE, '', { httpOnly: true, secure: true, sameSite: 'lax', path: '/api/faucet', maxAge: 0 })
    return response
  } catch { return NextResponse.json({ error: 'Sign-out could not be confirmed.' }, { status: 503, headers }) }
}
