import { requestOrigin } from '@/lib/server/origin'
import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import { createPublicClient, http, recoverMessageAddress } from 'viem'
import {
  NONCE_COOKIE,
  SESSION_COOKIE,
  createSessionToken,
  sessionCookieOptions,
} from '@/lib/auth/session'
import { consumeNonce } from '@/lib/auth/nonces'
import { validateSignInMessage } from '@/lib/auth/siwe'
import { NETWORKS } from '@/lib/genlayer/networks'
import { readJsonBody, safeRequestError } from '@/lib/server/http'
import { getClientIp, rateLimit } from '@/lib/ratelimit'

export async function POST(req: NextRequest) {
  const limit = await rateLimit(`sign-in-verify:${getClientIp(req)}`, 10, 60, {
    requireDurable: process.env.NODE_ENV === 'production',
  })
  if (!limit.allowed)
    return NextResponse.json(
      {
        error: limit.unavailable
          ? 'Sign-in is temporarily unavailable.'
          : 'Too many sign-in attempts.',
      },
      {
        status: limit.unavailable ? 503 : 429,
        headers: { 'Retry-After': String(limit.retryAfter) },
      }
    )
  let body: Record<string, unknown>
  try {
    body = await readJsonBody(req, 24_576)
  } catch (cause) {
    const failure = safeRequestError(cause)
    return NextResponse.json({ error: failure.error }, { status: failure.status })
  }
  const { message, signature } = body
  if (
    typeof message !== 'string' ||
    typeof signature !== 'string' ||
    !/^0x(?:[0-9a-f]{2}){1,4096}$/i.test(signature)
  )
    return NextResponse.json(
      { error: 'A sign-in message and valid hex signature are required.' },
      { status: 400 }
    )
  const nonce = req.cookies.get(NONCE_COOKIE)?.value
  if (!nonce)
    return NextResponse.json(
      { error: 'The sign-in challenge expired. Request another challenge.' },
      { status: 401 }
    )
  const origin = requestOrigin(req)
  let fields: ReturnType<typeof validateSignInMessage>
  try {
    fields = validateSignInMessage(message, nonce, origin)
  } catch (cause) {
    return NextResponse.json(
      { error: cause instanceof Error ? cause.message : 'Invalid sign-in message.' },
      { status: 401 }
    )
  }
  let valid = false
  let verification: 'eoa' | 'contract' = 'eoa'
  try {
    valid =
      (
        await recoverMessageAddress({ message, signature: signature as `0x${string}` })
      ).toLowerCase() === fields.address.toLowerCase()
  } catch {
    /* A registered contract wallet may use EIP-1271 instead of an EOA signature. */
  }
  if (!valid) {
    const network = Object.values(NETWORKS).find(
      (item) => item.chainId === fields.chainId && item.status !== 'retired'
    )
    if (network) {
      try {
        const client = createPublicClient({
          transport: http(network.chainRpcUrl, { timeout: 10_000, retryCount: 0 }),
        })
        if ((await client.getChainId()) === fields.chainId) {
          valid = await client.verifyMessage({
            address: fields.address,
            message,
            signature: signature as `0x${string}`,
          })
          verification = 'contract'
        }
      } catch {
        /* Unsupported contract-wallet verification never establishes a session. */
      }
    }
  }
  if (!valid)
    return NextResponse.json(
      { error: 'The signature could not be verified for this wallet and chain.' },
      { status: 401 }
    )
  try {
    if (!(await consumeNonce(nonce, origin)))
      return NextResponse.json(
        { error: 'The sign-in challenge was already used or expired.' },
        { status: 401 }
      )
    const token = await createSessionToken(fields.address, fields.chainId, verification)
    const response = NextResponse.json({ address: fields.address.toLowerCase() })
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions)
    response.cookies.delete(NONCE_COOKIE)
    response.headers.set('Cache-Control', 'no-store')
    return response
  } catch {
    return NextResponse.json(
      { error: 'Sign-in is temporarily unavailable. Request a new challenge and retry.' },
      { status: 503 }
    )
  }
}
