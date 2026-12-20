import { NextResponse } from 'next/server'
import { configuredFaucetTreasury, FAUCET_PUBLIC_DEFAULTS } from '@/lib/faucets/public-policy'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
import { readBlockchainNetwork } from '@/lib/genlayer/blockchain-read'
import { publicFaucetReadService } from '@/lib/faucets/public-service'

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'no-store' }
  const client = await rateLimit(`faucet-status:${getClientIp(request)}`, 6, 60, { requireDurable: true })
  const quota = client.allowed ? await rateLimit('faucet-status:global', 60, 60, { requireDurable: true }) : client
  if (!quota.allowed) return NextResponse.json({ status: 'unavailable' }, { status: quota.unavailable ? 503 : 429, headers })
  const treasury = configuredFaucetTreasury()
  let balance = null
  let distribution = null
  try { distribution = await publicFaucetReadService()?.publicSummary() ?? null } catch { /* Unverified storage has no public statistics. */ }
  if (treasury) {
    try { balance = await readBlockchainNetwork('genlayer-testnet', treasury, request.signal) } catch { /* No stale balance. */ }
  }
  return NextResponse.json({ claimsEnabled: false, status: 'unavailable', treasury, balance,
    distribution, policy: distribution?.policy ?? FAUCET_PUBLIC_DEFAULTS,
    requirements: ['GitHub OAuth', 'Wallet ownership verification', 'Turnstile', 'Hosted durable journal', 'Restricted signer qualification'] }, { headers })
}
