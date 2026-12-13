import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'
import { rateLimit, getClientIp } from '@/lib/ratelimit'
import { readJsonBody } from '@/lib/server/http'
import { getSession } from '@/lib/auth/session'
import { hashWallet, walletHashEpoch } from './hashWallet'
import { analyticsEvent } from './event-policy'
import { analyticsRequestContext } from './request-context'

export async function POST(req: NextRequest) {
  // Analytics is optional. Drop malformed, over-limit, and unavailable events
  // silently so it cannot interrupt an application action.
  const done = () => NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
  try {
    if (!isSupabaseConfigured()) return done()
    const limit = await rateLimit(`analytics:${getClientIp(req)}`, 100, 60, {
      requireDurable: process.env.NODE_ENV === 'production',
    })
    if (!limit.allowed) return done()
    const event = analyticsEvent(await readJsonBody(req, 8192))
    if (!event) return done()
    const session = await getSession()
    await getSupabaseAdmin()
      .from('analytics_events')
      .insert({
        ...event,
        metadata: { ...event.metadata, ...analyticsRequestContext(req, ['production', 'staging'].includes(process.env.DEPLOYMENT_ENV || '')), ingest_version: 3, wallet_hash_epoch: walletHashEpoch() },
        wallet_hash: session?.address ? hashWallet(session.address) : null,
        user_agent: null,
      })
  } catch {
    /* No raw request, provider error, or credential is logged. */
  }
  return done()
}
