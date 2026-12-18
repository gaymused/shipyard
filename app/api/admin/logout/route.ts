import { NextResponse } from 'next/server'
import { ADMIN_SESSION_COOKIE } from '@/lib/auth/session'
import { requestOrigin } from '@/lib/server/origin'

// Clears only password-admin authentication. Wallet SIWE remains signed in.
export function POST(): Promise<NextResponse>
// Next's production validator reads the last overload as the HTTP signature.
export function POST(request: Request): Promise<NextResponse>
export async function POST(request?: Request) {
  const headers = { 'Cache-Control': 'no-store' }
  if (request && request.headers.get('origin') !== requestOrigin(request)) {
    return NextResponse.json({ error: 'Request origin is not allowed.' }, { status: 403, headers })
  }
  const res = NextResponse.json({ ok: true }, { headers })
  res.cookies.delete(ADMIN_SESSION_COOKIE)
  return res
}
