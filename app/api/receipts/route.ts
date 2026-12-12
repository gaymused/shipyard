import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
import { RequestError, safeRequestError } from '@/lib/server/http'
import { decisionReceipt } from '@/lib/records/decision-receipt'
import { isNetworkId } from '@/lib/genlayer/networks'

const headers = { 'Cache-Control': 'no-store' }
export async function GET(req: NextRequest) {
  try {
    const hash = req.nextUrl.searchParams.get('hash')
    const environmentId = req.nextUrl.searchParams.get('environmentId')
    if (
      !hash ||
      !/^0x[0-9a-f]{64}$/i.test(hash) ||
      !environmentId ||
      !/^[a-z-]+:0x[0-9a-f]{64}$/.test(environmentId) ||
      !isNetworkId(environmentId.split(':')[0])
    )
      throw new RequestError(
        400,
        'Provide a transaction ID and exact recorded environment identity.'
      )
    if (!isSupabaseConfigured())
      throw new RequestError(503, 'Decision receipts are not configured.')
    const quota = await rateLimit(`decision-receipts:${getClientIp(req)}`, 30, 60, {
      requireDurable: process.env.NODE_ENV === 'production'
    })
    if (!quota.allowed)
      throw new RequestError(
        quota.unavailable ? 503 : 429,
        'Decision receipts are temporarily limited. Retry later.'
      )
    const db = getSupabaseAdmin()
    const transaction = await db
      .from('confirmed_transactions')
      .select(
        'environment_id,tx_id,sender,kind,address,method,phase,successful,execution_result,chain_created_at,observed_at,evidence'
      )
      .eq('environment_id', environmentId)
      .eq('tx_id', hash.toLowerCase())
      .maybeSingle()
    if (transaction.error) throw new Error('Decision receipt unavailable')
    if (!transaction.data)
      throw new RequestError(
        404,
        'No server observation is recorded for this transaction and environment.'
      )
    const environment = await db
      .from('consensus_environments')
      .select('network,chain_id')
      .eq('identity', environmentId)
      .single()
    if (environment.error) throw new Error('Receipt environment unavailable')
    const deployment = transaction.data.address
      ? await db
          .from('contract_deployments')
          .select('source_hash,source_matched,source_provenance,deploy_tx')
          .eq('environment_id', environmentId)
          .eq('address', transaction.data.address)
          .order('confirmed_at', { ascending: false })
          .limit(2)
      : { data: [], error: null }
    if (deployment.error) throw new Error('Receipt source unavailable')
    const snapshot = await db
      .from('transaction_receipt_observations')
      .select('phase,details,digest,observed_at')
      .eq('environment_id', environmentId)
      .eq('tx_id', hash.toLowerCase())
      .order('observed_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (snapshot.error) throw new Error('Receipt snapshot unavailable')
    return NextResponse.json(
      decisionReceipt(
        transaction.data,
        environment.data,
        deployment.data?.length === 1 ? deployment.data[0] : null,
        snapshot.data
      ),
      {
        headers
      }
    )
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
