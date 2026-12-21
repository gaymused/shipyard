import { NextResponse } from 'next/server'
import { readJsonBody, RequestError } from '@/lib/server/http'
import { requestOrigin } from '@/lib/server/origin'
import type { VerifiedFaucetApplicant } from './public-reservations'

export interface FaucetClaimSubmission {
  submit(requestId: string, proof: { requestId: string }): Promise<{
    status: string
    transactionHash?: string
  }>
}

/** The host supplies an independently qualified operation, never request JSON.
 * Missing qualification leaves admission unconsumed and cannot touch a signer.
 */
export function publicFaucetClaimHandler(dependencies: {
  origin: () => string
  rateLimit: (request: Request) => Promise<{ allowed: boolean; unavailable?: boolean }>
  applicant: () => Promise<VerifiedFaucetApplicant | null>
  operation: () => Promise<FaucetClaimSubmission | null>
}) {
  return async function POST(request: Request) {
    const headers = { 'Cache-Control': 'no-store' }
    try {
      const origin = requestOrigin(request)
      if (request.headers.get('origin') !== origin || dependencies.origin() !== origin)
        return NextResponse.json({ error: 'Invalid origin.' }, { status: 403, headers })
      const quota = await dependencies.rateLimit(request)
      if (!quota.allowed)
        return NextResponse.json({ error: 'Claim admission is unavailable.' }, { status: quota.unavailable ? 503 : 429, headers })
      const applicant = await dependencies.applicant()
      if (!applicant)
        return NextResponse.json({ error: 'GitHub and wallet authentication required.' }, { status: 401, headers })
      // Enforce this route's media contract independently of the host's shared
      // body-reader implementation, which may only bound and parse JSON.
      const media = request.headers.get('content-type')?.trim() ?? ''
      if (!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(media))
        throw new RequestError(415, 'Use application/json with UTF-8 encoding.')
      const body = await readJsonBody(request, 1024)
      if (Object.keys(body).length !== 1 || typeof body.requestId !== 'string' || !/^[a-zA-Z0-9_-]{16,128}$/.test(body.requestId))
        return NextResponse.json({ error: 'A claim request identity is required.' }, { status: 400, headers })
      const operation = await dependencies.operation()
      if (!operation)
        return NextResponse.json({ status: 'unavailable', claimsEnabled: false }, { status: 503, headers })
      // The operation independently reauthenticates before reservation/signing.
      const result = await operation.submit(body.requestId, { requestId: body.requestId })
      const codes: Record<string, number> = {
        broadcast: 202, confirmed: 200, failed: 409, 'recovery-required': 202,
        unavailable: 503, denied: 403, duplicate: 409, cooldown: 429,
        quota: 429, treasury: 503, conflict: 409, unknown: 202,
      }
      if (!Object.hasOwn(codes, result.status) || (result.transactionHash !== undefined &&
          !/^0x[0-9a-f]{64}$/i.test(result.transactionHash))) throw new Error('Invalid claim result.')
      return NextResponse.json({ status: result.status,
        ...(result.transactionHash ? { transactionHash: result.transactionHash } : {}) }, { status: codes[result.status], headers })
    } catch (cause) {
      if (cause instanceof RequestError) return NextResponse.json({ error: cause.message }, { status: cause.status, headers })
      return NextResponse.json({ error: 'Claim admission is unavailable.' }, { status: 503, headers })
    }
  }
}
