import { NextResponse } from 'next/server'
import { isProbeDeployment } from '@/lib/genlayer/finalized-read-probes'
import { readFinalizedProbe } from '@/lib/genlayer/finalized-read-probe-server'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
import { requestOrigin } from '@/lib/server/origin'

const headers = { 'Cache-Control': 'no-store' }

export async function POST(request: Request) {
  if (request.headers.get('origin') !== requestOrigin(request) || request.headers.get('sec-fetch-site') === 'cross-site')
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403, headers })
  const url = new URL(request.url)
  const network = url.searchParams.get('network')
  if (!isProbeDeployment(network) || [...url.searchParams].length !== 1 || request.body !== null)
    return NextResponse.json({ error: 'Invalid finalized probe request.' }, { status: 400, headers })
  const rate = await rateLimit(`finalized-contract-probe:${getClientIp(request)}`, 4, 60, { requireDurable: true })
  const quota = rate.allowed ? await rateLimit('finalized-contract-probe:global', 30, 60, { requireDurable: true }) : rate
  if (!quota.allowed) return NextResponse.json({ error: quota.unavailable ? 'Read service is unavailable.' : 'Read quota exceeded.' },
    { status: quota.unavailable ? 503 : 429, headers: { ...headers, 'Retry-After': String(quota.retryAfter) } })
  try {
    return NextResponse.json(await readFinalizedProbe(network, AbortSignal.any([request.signal, AbortSignal.timeout(12_000)])), { headers })
  } catch {
    return NextResponse.json({ error: 'The finalized contract read could not be verified.' }, { status: 503, headers })
  }
}
