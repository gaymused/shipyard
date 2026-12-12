import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import { isAddress } from 'viem'
import { isNetworkId } from '@/lib/genlayer/networks'
import { checkedHash } from '@/lib/genlayer/client'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'
import { readJsonBody, safeRequestError } from '@/lib/server/http'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
import { reconcileSubmission } from './admission'

export async function POST(req: NextRequest) {
  if (!isSupabaseConfigured())
    return NextResponse.json({ error: 'The registry is not configured.' }, { status: 503 })
  const limit = await rateLimit(`registry-admission:${getClientIp(req)}`, 30, 3600, {
    requireDurable: process.env.NODE_ENV === 'production',
  })
  if (!limit.allowed)
    return NextResponse.json(
      {
        error: limit.unavailable
          ? 'Registry admission is temporarily unavailable.'
          : 'Too many registry submissions.',
      },
      {
        status: limit.unavailable ? 503 : 429,
        headers: { 'Retry-After': String(limit.retryAfter) },
      }
    )
  try {
    const body = await readJsonBody(req, 4096)
    if (
      typeof body.address !== 'string' ||
      !isAddress(body.address) ||
      !isNetworkId(body.network) ||
      body.network === 'localnet' ||
      typeof body.deployTx !== 'string'
    )
      return NextResponse.json(
        { error: 'A valid hosted environment, address, and deployment transaction are required.' },
        { status: 400 }
      )
    let hash: string
    try {
      hash = checkedHash(body.deployTx).toLowerCase()
    } catch {
      return NextResponse.json(
        { error: 'The deployment transaction ID must be a 32-byte hex value.' },
        { status: 400 }
      )
    }
    const address = body.address.toLowerCase(),
      network = body.network
    const db = getSupabaseAdmin()
    const { error: insertError } = await db
      .from('deployment_submissions')
      .upsert(
        { address, network, deploy_tx: hash },
        { onConflict: 'network,address,deploy_tx', ignoreDuplicates: true }
      )
    if (insertError) throw new Error('Submission storage is unavailable.')
    const { data, error } = await db
      .from('deployment_submissions')
      .select('id,status')
      .eq('network', network)
      .eq('address', address)
      .eq('deploy_tx', hash)
      .single()
    if (error || !data) throw new Error('Submission storage is unavailable.')
    if (data.status === 'rejected')
      return NextResponse.json(
        {
          ok: false,
          status: 'rejected',
          error: 'The supplied deployment did not meet the evidence requirements.',
        },
        { status: 422 }
      )
    const result = await reconcileSubmission({ id: data.id, network, address, deploy_tx: hash })
    return NextResponse.json(
      { ok: result.status !== 'rejected', ...result },
      { status: result.status === 'pending' ? 202 : result.status === 'rejected' ? 422 : 200 }
    )
  } catch (cause) {
    const failure = safeRequestError(cause)
    return NextResponse.json({ error: failure.error }, { status: failure.status })
  }
}
