import { NextRequest, NextResponse } from 'next/server'
import { dispatchWebhooks } from '@/lib/webhooks/dispatch'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'
export async function GET(req: NextRequest) {
  if (
    !process.env.CRON_SECRET ||
    req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`
  )
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!isSupabaseConfigured())
    return NextResponse.json({ error: 'Notification storage is unavailable.' }, { status: 503 })
  try {
    const result = await dispatchWebhooks()
    const pruned = await getSupabaseAdmin().rpc('prune_workspace_webhook_history')
    if (pruned.error) throw new Error('Notification cleanup unavailable')
    return NextResponse.json(
      { ...result, pruned: pruned.data },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch {
    return NextResponse.json(
      { error: 'Webhook dispatch did not complete. Leased deliveries remain recoverable.' },
      { status: 503 }
    )
  }
}
