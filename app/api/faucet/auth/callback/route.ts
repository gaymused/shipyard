import { NextRequest, NextResponse } from 'next/server'
import { completeFaucetGithubSignIn, faucetGithubOrigin, FAUCET_GITHUB_COOKIE, FAUCET_OAUTH_COOKIE } from '@/lib/faucets/github-identity'
import { requestOrigin } from '@/lib/server/origin'
import { getClientIp, rateLimit } from '@/lib/ratelimit'

export async function GET(request: NextRequest) {
  const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }
  try {
    const origin = faucetGithubOrigin()
    if (requestOrigin(request) !== origin) throw new Error()
    const query = request.nextUrl.searchParams
    if ([...query.keys()].some(key => !['code', 'state'].includes(key)) || query.getAll('code').length !== 1 || query.getAll('state').length !== 1) throw new Error()
    const client = await rateLimit(`faucet-oauth-callback:${getClientIp(request)}`, 6, 60, { requireDurable: true })
    const quota = client.allowed ? await rateLimit('faucet-oauth-callback:global', 60, 60, { requireDurable: true }) : client
    if (!quota.allowed) throw new Error()
    const jwt = await completeFaucetGithubSignIn(query.get('code')!, query.get('state')!, request.cookies.get(FAUCET_OAUTH_COOKIE)?.value ?? '')
    const response = NextResponse.redirect(new URL('/faucet', origin), 303)
    for (const [key, value] of Object.entries(headers)) response.headers.set(key, value)
    response.cookies.set(FAUCET_GITHUB_COOKIE, jwt, { httpOnly: true, secure: true, sameSite: 'lax', path: '/api/faucet', maxAge: 3600 })
    response.cookies.set(FAUCET_OAUTH_COOKIE, '', { httpOnly: true, secure: true, sameSite: 'lax', path: '/api/faucet/auth', maxAge: 0 })
    return response
  } catch { return NextResponse.json({ error: 'GitHub sign-in could not be verified. Restart sign-in.' }, { status: 400, headers }) }
}
