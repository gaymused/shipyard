import { requestOrigin } from '@/lib/server/origin'
import { NextRequest, NextResponse } from 'next/server'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
import { readJsonBody, RequestError, safeRequestError } from '@/lib/server/http'
import { registrationParameters } from '@/lib/handoff/registered'
import { registerHandoff, accessHandoff } from '@/lib/handoff/requests'
import { readEnvironmentIdentity } from '@/lib/genlayer/environment'
import type { NetworkId } from '@/types'

const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }
export async function POST(req: NextRequest) {
  try {
    const origin = req.headers.get('origin')
    if (origin && origin !== requestOrigin(req))
      throw new RequestError(403, 'Cross-origin browser handoff requests are not accepted.')
    const body = await readJsonBody(req, 196608)
    const operation = body.operation
    if (!['register', 'review', 'claim', 'complete', 'poll'].includes(String(operation)))
      throw new RequestError(400, 'Choose a registered handoff operation.')
    const fields =
      operation === 'register'
        ? ['operation', 'v', 'parameters']
        : operation === 'complete'
          ? ['operation', 'id', 'token', 'payload']
          : ['operation', 'id', 'token']
    if (Object.keys(body).some((key) => !fields.includes(key)))
      throw new RequestError(400, 'The handoff operation contains unsupported fields.')
    const quota = await rateLimit(
      `handoff-v2:${getClientIp(req)}:${operation === 'register' ? 'register' : 'access'}`,
      operation === 'register' ? 10 : 120,
      60,
      { requireDurable: true }
    )
    if (!quota.allowed)
      throw new RequestError(
        quota.unavailable ? 503 : 429,
        'Handoff requests are temporarily limited. Retry later.'
      )
    if (operation === 'register') {
      const parameters = registrationParameters({ v: body.v, parameters: body.parameters })
      if (parameters.network !== 'localnet') {
        const identity = await readEnvironmentIdentity(parameters.network as NetworkId)
        if (parameters.environmentId && parameters.environmentId !== identity)
          throw new RequestError(
            409,
            'The requested environment changed. Refresh its identity before preparing a handoff.'
          )
        parameters.environmentId = identity
      }
      const registration = await registerHandoff(parameters)
      const reviewUrl = new URL('/handoff', requestOrigin(req))
      reviewUrl.searchParams.set('request', registration.id)
      reviewUrl.hash = new URLSearchParams({ review: registration.reviewToken }).toString()
      return NextResponse.json(
        {
          ...registration,
          reviewUrl: reviewUrl.href,
          disclosure:
            'Request source and arguments are stored for at most ten minutes. Do not send private keys, seed phrases, signing credentials, or secrets.'
        },
        { status: 201, headers }
      )
    }
    const result = await accessHandoff(String(operation), body.id, body.token, body.payload)
    return NextResponse.json(result, { headers })
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
