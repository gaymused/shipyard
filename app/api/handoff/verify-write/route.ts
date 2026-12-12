import { requestOrigin } from '@/lib/server/origin'
import { NextRequest, NextResponse } from 'next/server'
import { verifyAgentWrite, type ExpectedWrite } from '@/lib/handoff/verify-write'
import { readJsonBody, RequestError, safeRequestError } from '@/lib/server/http'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }
export async function POST(req: NextRequest) {
  try {
    const origin = req.headers.get('origin')
    if (origin && origin !== requestOrigin(req))
      throw new RequestError(403, 'Cross-origin browser verification requests are not accepted.')
    const quota = await rateLimit(`agent-write-verification:${getClientIp(req)}`, 6, 60, {
      requireDurable: process.env.NODE_ENV === 'production'
    })
    if (!quota.allowed)
      throw new RequestError(
        quota.unavailable ? 503 : 429,
        'Independent verification is temporarily limited. Retry later.'
      )
    const body = await readJsonBody(req, 24576)
    if (
      body.v !== 1 ||
      Object.keys(body).some((key) => !['v', 'hash', 'expected'].includes(key)) ||
      typeof body.hash !== 'string' ||
      !/^0x[0-9a-f]{64}$/i.test(body.hash)
    )
      throw new RequestError(400, 'Provide a version 1 transaction verification request.')
    const expected = body.expected
    const fields = [
      'network',
      'environmentId',
      'sender',
      'address',
      'calldata',
      'valueBaseUnits',
      'maximumInitialDeposit',
      'sourceHash'
    ]
    if (
      !expected ||
      typeof expected !== 'object' ||
      Array.isArray(expected) ||
      Object.keys(expected).length !== fields.length ||
      Object.entries(expected).some(
        ([key, value]) => !fields.includes(key) || typeof value !== 'string'
      )
    )
      throw new RequestError(
        400,
        'Provide the complete bounded original caller intent without additional fields.'
      )
    let result
    try {
      result = await verifyAgentWrite(body.hash, expected as ExpectedWrite)
    } catch {
      throw new RequestError(
        400,
        'Original caller intent is incomplete or unsupported. Provide exact address, source, calldata, value, environment and deposit bounds.'
      )
    }
    return NextResponse.json(
      {
        ...result,
        checkedAt: new Date().toISOString(),
        verificationVersion: 1,
        trust:
          'The caller must retain and compare its original intent. This server observation is not a cryptographic network proof or an authorization to retry.'
      },
      { headers }
    )
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
