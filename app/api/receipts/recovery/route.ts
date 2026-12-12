import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'
import { rateLimit, getClientIp } from '@/lib/ratelimit'
import { RequestError, safeRequestError } from '@/lib/server/http'
import { isNetworkId, NETWORKS } from '@/lib/genlayer/networks'
import { inspectRecoveryGuidance } from '@/lib/records/recovery-guidance'

const headers = { 'Cache-Control': 'private, no-store' }
export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session?.address)
      throw new RequestError(401, 'Sign in as the submitting wallet to check recovery.')
    const environmentId = req.nextUrl.searchParams.get('environmentId'),
      hash = req.nextUrl.searchParams.get('hash'),
      network = environmentId?.split(':')[0]
    if (
      !environmentId ||
      !hash ||
      !isNetworkId(network) ||
      !new RegExp(`^${network}:0x[0-9a-f]{64}$`).test(environmentId) ||
      !/^0x[0-9a-f]{64}$/i.test(hash)
    )
      throw new RequestError(400, 'Choose an exact recorded environment and transaction ID.')
    if (session.verification === 'contract' && session.chainId !== NETWORKS[network].chainId)
      throw new RequestError(403, 'This contract-wallet session does not cover the recorded chain.')
    if (!isSupabaseConfigured())
      throw new RequestError(503, 'Transaction records are not configured.')
    const quota = await rateLimit(
      `receipt-recovery:${session.address}:${getClientIp(req)}`,
      6,
      60,
      { requireDurable: process.env.NODE_ENV === 'production' }
    )
    if (!quota.allowed)
      throw new RequestError(
        quota.unavailable ? 503 : 429,
        'Recovery checks are temporarily limited. Retry later.'
      )
    const stored = await getSupabaseAdmin()
      .from('confirmed_transactions')
      .select('sender,address,kind')
      .eq('environment_id', environmentId)
      .eq('tx_id', hash.toLowerCase())
      .maybeSingle()
    if (stored.error) throw new Error('Transaction record unavailable')
    if (!stored.data || stored.data.sender !== session.address.toLowerCase())
      throw new RequestError(
        403,
        'Only the recorded submitting wallet can check recovery for this transaction.'
      )
    if (stored.data.kind !== 'write' || !stored.data.address)
      throw new RequestError(
        400,
        'This recovery guidance supports recorded contract writes. Keep deployment recovery in its original transaction review.'
      )
    const result = await inspectRecoveryGuidance({
      network,
      environmentId,
      hash,
      sender: stored.data.sender,
      address: stored.data.address
    })
    return NextResponse.json(result, { headers })
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
