import { NextRequest, NextResponse } from 'next/server'
import { FAUCET_GITHUB_COOKIE, readFaucetGithubSession, revokeFaucetGithubSession, faucetGithubOrigin } from '@/lib/faucets/github-identity'
import { requestOrigin } from '@/lib/server/origin'

const headers = { 'Cache-Control': 'no-store' }
export async function GET(request: NextRequest) {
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
