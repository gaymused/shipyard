import { NextResponse } from 'next/server'
import { beginFaucetGithubSignIn, faucetGithubOrigin, FAUCET_OAUTH_COOKIE } from '@/lib/faucets/github-identity'
import { requestOrigin } from '@/lib/server/origin'
import { rateLimit, getClientIp } from '@/lib/ratelimit'

export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'no-store' }
  if (request.headers.get('origin') !== requestOrigin(request)) return NextResponse.json({ error: 'Invalid origin.' }, { status: 403, headers })
  try {
    if (requestOrigin(request) !== faucetGithubOrigin()) throw new Error()
    const client = await rateLimit(`faucet-oauth:${getClientIp(request)}`, 6, 60, { requireDurable: true })
    const quota = client.allowed ? await rateLimit('faucet-oauth:global', 60, 60, { requireDurable: true }) : client
    if (!quota.allowed) return NextResponse.json({ error: 'Sign-in unavailable.' }, { status: quota.unavailable ? 503 : 429, headers })
    const result = await beginFaucetGithubSignIn()
    const response = NextResponse.json({ url: result.url }, { headers })
    response.cookies.set(FAUCET_OAUTH_COOKIE, result.browser, { httpOnly: true, secure: true, sameSite: 'lax', path: '/api/faucet/auth', maxAge: 300 })
    return response
  } catch { return NextResponse.json({ error: 'GitHub sign-in is unavailable.' }, { status: 503, headers }) }
}
