import { NextRequest, NextResponse } from 'next/server'
import { rateLimit, getClientIp } from '@/lib/ratelimit'
import { readJsonBody, safeRequestError } from '@/lib/server/http'
import { isSupabaseConfigured, getSupabaseAdmin } from '@/lib/supabase/server'
import { queueLegacyDeployments } from '@/lib/records/maintenance'
import { reconcilePending } from '@/lib/records/admission'
import { runAddressIndexBatch } from '@/lib/records/address-index'

export async function POST(req: NextRequest) {
  if (!isSupabaseConfigured())
    return NextResponse.json({ error: 'Confirmed records are not configured.' }, { status: 503 })
  const limit = await rateLimit(`records-maintenance:${getClientIp(req)}`, 5, 60, {
    requireDurable: process.env.NODE_ENV === 'production'
  })
  if (!limit.allowed)
    return NextResponse.json(
      { error: 'Record maintenance is temporarily unavailable.' },
      { status: limit.unavailable ? 503 : 429 }
    )
  try {
    const body = await readJsonBody(req, 2048)
    if (body.action === 'retry-index') {
      const result = await getSupabaseAdmin().rpc('retry_blocked_address_index_jobs')
      if (result.error) throw new Error('Blocked indexing work could not be retried.')
      return NextResponse.json(
        { queued: result.data },
        { headers: { 'Cache-Control': 'no-store' } }
      )
    }
    if (body.action === 'index-addresses')
      return NextResponse.json(await runAddressIndexBatch(), {
        headers: { 'Cache-Control': 'no-store' }
      })
    if (body.action === 'queue-legacy')
      return NextResponse.json(
        await queueLegacyDeployments(typeof body.after === 'string' ? body.after : undefined),
        { headers: { 'Cache-Control': 'no-store' } }
      )
    if (body.action === 'reconcile')
      return NextResponse.json(await reconcilePending(2), {
        headers: { 'Cache-Control': 'no-store' }
      })
    return NextResponse.json(
      { error: 'Choose a supported record maintenance action.' },
      { status: 400 }
    )
  } catch (cause) {
    const failure = safeRequestError(cause)
    return NextResponse.json({ error: failure.error }, { status: failure.status })
  }
}
