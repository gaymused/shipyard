import { NextResponse } from 'next/server'
import { sha256, toHex, type Hex } from 'viem'
import { createHmac } from 'node:crypto'
import { authenticatedFaucetApplicant } from '@/lib/faucets/public-service'
import { faucetGithubOrigin } from '@/lib/faucets/github-identity'
import { claimAdmission, type ClaimChallenge } from '@/lib/faucets/claim-admission'
import { verifyFaucetTurnstile } from '@/lib/faucets/turnstile'
import { retainPublicFaucetAdmission } from '@/lib/faucets/public-admission'
import { FAUCET_PUBLIC_DEFAULTS } from '@/lib/faucets/public-policy'
import { getRedis } from '@/lib/redis'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
import { readJsonBody } from '@/lib/server/http'
import { requestOrigin } from '@/lib/server/origin'

export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'no-store' }
  if (request.headers.get('origin') !== requestOrigin(request)) return NextResponse.json({ error: 'Invalid origin.' }, { status: 403, headers })
  // This route's media contract does not depend on the shared host body reader.
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(request.headers.get('content-type')?.trim() ?? ''))
    return NextResponse.json({ error: 'Use application/json with UTF-8 encoding.' }, { status: 415, headers })
  try {
    const origin = faucetGithubOrigin()
    if (requestOrigin(request) !== origin) throw new Error()
    const client = await rateLimit(`faucet-ownership:${getClientIp(request)}`, 6, 60, { requireDurable: true })
    const quota = client.allowed ? await rateLimit('faucet-ownership:global', 60, 60, { requireDurable: true }) : client
    if (!quota.allowed) throw new Error()
    const identity = await authenticatedFaucetApplicant()
    if (!identity) return NextResponse.json({ error: 'GitHub and wallet authentication required.' }, { status: 401, headers })
    const redis = getRedis(), privacyKey = process.env.SHIPYARD_FAUCET_IP_SECRET
    if (!redis || !privacyKey || new TextEncoder().encode(privacyKey).length < 32) throw new Error()
    const context = { ...identity, accountDigest: identity.accountDigest as Hex, wallet: identity.wallet as Hex,
      ipDigest: `0x${createHmac('sha256', privacyKey).update(getClientIp(request)).digest('hex')}` as Hex }
    const admission = claimAdmission({ faucet: 'shipyard-public', chainId: 4221, genesisHash: FAUCET_PUBLIC_DEFAULTS.genesisHash as Hex, origin,
      accountDailyLimit: 1, ipDailyLimit: 4, accountDailyChallengeLimit: 6, ipDailyChallengeLimit: 12 }, redis,
    { enabled: async () => process.env.SHIPYARD_FAUCET_OWNERSHIP_QUALIFIED === 'true', captcha: verifyFaucetTurnstile })
    const body = await readJsonBody(request, 12288)
    if (body.action === 'challenge' && typeof body.requestId === 'string' && Object.keys(body).every(key => ['action', 'requestId'].includes(key)))
      return NextResponse.json(await admission.challenge(context, body.requestId), { headers })
    if (body.action === 'verify' && Object.keys(body).every(key => ['action', 'challenge', 'signature', 'captchaToken'].includes(key))) {
      const result = await admission.admit(context, { challenge: body.challenge as ClaimChallenge, signature: body.signature as Hex, captchaToken: body.captchaToken as string })
      if (result === 'admitted') {
        const requestId = (body.challenge as ClaimChallenge).requestId
        if (!await retainPublicFaucetAdmission(redis, requestId, identity, origin)) throw new Error()
        return NextResponse.json({ ownershipVerified: true, payoutEnabled: false, requestDigest: sha256(toHex(requestId)) }, { headers })
      }
      return NextResponse.json({ error: 'Ownership challenge could not be verified.' }, { status: 403, headers })
    }
    return NextResponse.json({ error: 'Invalid ownership request.' }, { status: 400, headers })
  } catch { return NextResponse.json({ error: 'Faucet ownership verification is unavailable.' }, { status: 503, headers }) }
}
