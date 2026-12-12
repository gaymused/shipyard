import { requestOrigin } from '@/lib/server/origin'
import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
import { readJsonBody, RequestError, safeRequestError } from '@/lib/server/http'
import { savedCommand } from '@/lib/saved/input'

const headers = { 'Cache-Control': 'private, no-store' }
async function authorize(req: NextRequest, write: boolean) {
  const session = await getSession()
  if (!session?.address)
    throw new RequestError(401, 'Sign in with your wallet to open saved applications.')
  if (write && req.headers.get('origin') !== requestOrigin(req))
    throw new RequestError(403, 'Saved-application updates must originate from this application.')
  if (!isSupabaseConfigured())
    throw new RequestError(503, 'Saved application records are not configured.')
  const quota = await rateLimit(
    `saved:${write ? 'write' : 'read'}:${session.address}:${getClientIp(req)}`,
    write ? 60 : 90,
    60,
    { requireDurable: process.env.NODE_ENV === 'production' }
  )
  if (!quota.allowed)
    throw new RequestError(
      quota.unavailable ? 503 : 429,
      'Saved-application requests are temporarily limited. Retry later.'
    )
  return session.address.toLowerCase()
}
function databaseError(error: { code?: string } | null) {
  if (!error) return
  if (error.code === '42501')
    throw new RequestError(403, 'This saved record is unavailable for your wallet.')
  if (error.code === '22023')
    throw new RequestError(400, 'Check the selected deployment and collection or watchlist limits.')
  throw new Error('Saved application records unavailable')
}
export async function GET(req: NextRequest) {
  try {
    const actor = await authorize(req, false)
    const { data, error } = await getSupabaseAdmin().rpc('read_wallet_saved_apps', {
      p_actor: actor
    })
    databaseError(error)
    return NextResponse.json(data, { headers })
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
export async function POST(req: NextRequest) {
  try {
    const actor = await authorize(req, true)
    const command = savedCommand(await readJsonBody(req, 4096), actor)
    const { data, error } = await getSupabaseAdmin().rpc(command.fn, command.args)
    databaseError(error)
    return NextResponse.json({ saved: true, id: data }, { headers })
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
