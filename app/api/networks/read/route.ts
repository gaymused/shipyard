import { NextRequest, NextResponse } from 'next/server'
import { isBlockchainId } from '@/lib/genlayer/networks'
import { readBlockchainNetwork } from '@/lib/genlayer/blockchain-read'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
import { isAddress } from 'viem'

const headers = {
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers })
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams
  const id = query.get('blockchain')
  const address = query.get('address') ?? undefined
  if (!isBlockchainId(id) || (address !== undefined && !isAddress(address)) ||
      [...query.keys()].some(key => !['blockchain', 'address'].includes(key)) ||
      query.getAll('blockchain').length !== 1 || query.getAll('address').length > 1)
    return NextResponse.json({ error: 'Invalid blockchain read request.' }, { status: 400, headers })
  const client = await rateLimit(`blockchain-read:${getClientIp(request)}`, 12, 60, { requireDurable: true })
  const global = client.allowed ? await rateLimit('blockchain-read:global', 120, 60, { requireDurable: true }) : client
  if (!global.allowed)
    return NextResponse.json({ error: global.unavailable ? 'Read service is unavailable.' : 'Read quota exceeded.' },
      { status: global.unavailable ? 503 : 429, headers: { ...headers, 'Retry-After': String(global.retryAfter) } })
  try {
    return NextResponse.json(await readBlockchainNetwork(id, address, request.signal), { headers })
  } catch {
    return NextResponse.json({ error: 'Blockchain reads could not be verified.', status: 'unavailable' }, { status: 503, headers })
  }
}
