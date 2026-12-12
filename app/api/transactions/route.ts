import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { isNetworkId } from '@/lib/genlayer/networks'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'
import { readJsonBody, safeRequestError } from '@/lib/server/http'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
import { inspectWrite } from '@/lib/records/write-evidence'

export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session?.address)
    return NextResponse.json(
      { error: 'Sign in before syncing transaction observations.' },
      { status: 401 }
    )
  if (!isSupabaseConfigured())
    return NextResponse.json(
      { error: 'Transaction observations are not configured.' },
      { status: 503 }
    )
  const limit = await rateLimit(
    `transaction-sync:${session.address}:${getClientIp(req)}`,
    60,
    3600,
    { requireDurable: process.env.NODE_ENV === 'production' }
  )
  if (!limit.allowed)
    return NextResponse.json(
      { error: 'Transaction syncing is temporarily unavailable.' },
      { status: limit.unavailable ? 503 : 429 }
    )
  try {
    const body = await readJsonBody(req, 2048)
    if (
      !isNetworkId(body.network) ||
      body.network === 'localnet' ||
      typeof body.hash !== 'string' ||
      !/^0x[0-9a-f]{64}$/i.test(body.hash)
    )
      return NextResponse.json(
        { error: 'Provide a hosted environment and transaction ID.' },
        { status: 400 }
      )
    const result = await inspectWrite(body.network, body.hash)
    if (result.status !== 'observed')
      return NextResponse.json(
        { error: result.reason },
        { status: result.status === 'pending' ? 503 : 422 }
      )
    if (
      result.evidence.sender !== session.address.toLowerCase() ||
      (session.verification === 'contract' && session.chainId !== result.environment.chain_id)
    )
      return NextResponse.json(
        {
          error:
            'This session cannot sync observations for that submitting address and environment.'
        },
        { status: 403 }
      )
    const db = getSupabaseAdmin()
    const environment = await db
      .from('consensus_environments')
      .upsert(result.environment, { onConflict: 'identity', ignoreDuplicates: true })
    if (environment.error) throw new Error('Environment unavailable')
    const stored = await db.rpc('record_write_receipt_observation', {
      p_evidence: result.evidence,
      p_details: result.receipt
    })
    if (stored.error) throw new Error('Observation unavailable')
    return NextResponse.json(
      {
        synced: true,
        environmentId: result.environment.identity,
        transactionId: result.evidence.tx_id,
        phase: result.evidence.phase,
        successful: result.evidence.successful,
        receiptRecorded: stored.data === true
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  } catch (cause) {
    const failure = safeRequestError(cause)
    return NextResponse.json({ error: failure.error }, { status: failure.status })
  }
}
export async function GET() {
  const session = await getSession()
  if (!session?.address)
    return NextResponse.json(
      { signedIn: false, transactions: [] },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  if (!isSupabaseConfigured())
    return NextResponse.json(
      { error: 'Transaction observations are not configured.' },
      { status: 503 }
    )
  try {
    const { data, error } = await getSupabaseAdmin()
      .from('confirmed_transactions')
      .select(
        'environment_id,tx_id,sender,kind,address,method,phase,successful,execution_result,chain_created_at,observed_at,consensus_environments!inner(network,chain_id)'
      )
      .eq('sender', session.address.toLowerCase())
      .order('observed_at', { ascending: false })
      .limit(200)
    if (error) throw new Error('Read unavailable')
    return NextResponse.json(
      {
        signedIn: true,
        transactions: data ?? [],
        coverage:
          'Up to 200 RPC-backed observations for this address. Nonfinal states may be stale until refreshed.'
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  } catch {
    return NextResponse.json(
      { error: 'Transaction observations are temporarily unavailable.' },
      { status: 503 }
    )
  }
}
