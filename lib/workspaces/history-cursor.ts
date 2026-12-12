import 'server-only'
import { SignJWT, jwtVerify } from 'jose'
import { RequestError } from '@/lib/server/http'

export type HistoryScope = {
  actor: string
  workspace: string
  section: 'audit' | 'releases' | 'incident'
  incident: string | null
}
const integer = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^(0|[1-9]\d{0,18})$/.test(value) &&
  BigInt(value) <= 9223372036854775807n
async function key() {
  const secret = process.env.SESSION_SECRET
  if (!secret || new TextEncoder().encode(secret).length < 32)
    throw new Error('History cursors are unavailable')
  return new Uint8Array(
    await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode('shipyard:workspace-history:v1\n' + secret)
    )
  )
}
export async function historyCursor(scope: HistoryScope, snapshot: string, before: string) {
  if (
    !integer(snapshot) ||
    !integer(before) ||
    BigInt(before) < 1n ||
    BigInt(before) > BigInt(snapshot)
  )
    throw new Error('Invalid history boundary')
  return new SignJWT({ ...scope, snapshot, before, v: 1 })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('shipyard')
    .setAudience('shipyard:workspace-history')
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(await key())
}
export async function readHistoryCursor(
  token: string | null,
  scope: HistoryScope
): Promise<{ snapshot: string | null; before: string | null }> {
  if (!token) return { snapshot: null, before: null }
  try {
    if (token.length > 2048) throw new Error()
    const { payload } = await jwtVerify(token, await key(), {
      issuer: 'shipyard',
      audience: 'shipyard:workspace-history',
      algorithms: ['HS256']
    })
    if (
      payload.v !== 1 ||
      Object.entries(scope).some(([name, value]) => payload[name] !== value) ||
      !integer(payload.snapshot) ||
      !integer(payload.before) ||
      BigInt(payload.before) < 1n ||
      BigInt(payload.before) > BigInt(payload.snapshot)
    )
      throw new Error()
    return { snapshot: payload.snapshot, before: payload.before }
  } catch {
    throw new RequestError(
      400,
      'This history page expired or belongs to another view. Open the latest history and start again.'
    )
  }
}
