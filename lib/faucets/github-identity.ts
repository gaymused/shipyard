import 'server-only'
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import { getRedis } from '@/lib/redis'

export const FAUCET_GITHUB_COOKIE = 'shipyard_faucet_github'
export const FAUCET_OAUTH_COOKIE = 'shipyard_faucet_oauth'
const lifetime = 3600
function configuration() {
  const origin = process.env.SHIPYARD_FAUCET_ORIGIN ?? ''
  const url = new URL(origin)
  const clientId = process.env.SHIPYARD_FAUCET_GITHUB_CLIENT_ID ?? ''
  const secret = process.env.SHIPYARD_FAUCET_GITHUB_CLIENT_SECRET ?? ''
  const sessionKey = process.env.SHIPYARD_FAUCET_AUTH_SECRET ?? ''
  const identityKey = process.env.SHIPYARD_FAUCET_IDENTITY_SECRET ?? ''
  if (url.origin !== origin || url.protocol !== 'https:' || !/^[a-zA-Z0-9_.-]{1,128}$/.test(clientId) ||
      !secret || /[\r\n]/.test(secret) || sessionKey.length < 32 || identityKey.length < 32 || identityKey === sessionKey) throw new Error('Faucet sign-in unavailable.')
  return { origin, clientId, secret, key: new TextEncoder().encode(sessionKey), identityKey: new TextEncoder().encode(identityKey), callback: `${origin}/api/faucet/auth/callback` }
}
const random = () => randomBytes(32).toString('hex')
const digest = (value: string, key: Uint8Array) => createHmac('sha256', key).update(value).digest('hex')
function storage() {
  const redis = getRedis()
  if (!redis) throw new Error('Durable faucet sign-in storage unavailable.')
  return redis
}
async function json(url: string, init: RequestInit) {
  const response = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(10000) })
  if (!response.ok || !response.body) throw new Error('GitHub authentication unavailable.')
  const reader = response.body.getReader(), decoder = new TextDecoder()
  let size = 0, text = ''
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.length
      if (size > 65536) throw new Error('GitHub authentication response exceeds limit.')
      text += decoder.decode(chunk.value, { stream: true })
    }
    return JSON.parse(text + decoder.decode()) as Record<string, unknown>
  } finally { await reader.cancel().catch(() => {}) }
}

export function faucetGithubOrigin() { return configuration().origin }

export async function beginFaucetGithubSignIn() {
  const config = configuration(), state = random(), browser = random(), issuedAt = Date.now()
  const verifier = random()
  const record = JSON.stringify({ binding: digest(browser, config.key), issuedAt, origin: config.origin, verifier })
  if (await storage().set(`shipyard:faucet:oauth:${digest(state, config.key)}`, record, { nx: true, ex: 300 }) !== 'OK')
    throw new Error('Faucet sign-in unavailable.')
  const url = new URL('https://github.com/login/oauth/authorize')
  url.searchParams.set('client_id', config.clientId)
  url.searchParams.set('redirect_uri', config.callback)
  url.searchParams.set('state', state)
  url.searchParams.set('code_challenge', createHash('sha256').update(verifier).digest('base64url'))
  url.searchParams.set('code_challenge_method', 'S256')
  // No email or repository scopes are requested.
  return { url: url.href, browser }
}

export interface FaucetGithubIdentity { accountDigest: `0x${string}`; githubCreatedAt: number }

export async function completeFaucetGithubSignIn(code: string, state: string, browser: string) {
  const config = configuration()
  if (!/^[a-zA-Z0-9_-]{1,256}$/.test(code) || !/^[a-f0-9]{64}$/.test(state) || !/^[a-f0-9]{64}$/.test(browser))
    throw new Error('Invalid faucet sign-in.')
  const raw: unknown = await storage().eval("local value=redis.call('GET',KEYS[1]); if value then redis.call('DEL',KEYS[1]); end; return value", [`shipyard:faucet:oauth:${digest(state, config.key)}`], [])
  const record = typeof raw === 'string' ? JSON.parse(raw) : raw
  const time = Date.now(), binding = digest(browser, config.key)
  if (!record || typeof record !== 'object' || !('binding' in record) || !('issuedAt' in record) || !('origin' in record) ||
      record.origin !== config.origin || !('verifier' in record) || typeof record.verifier !== 'string' || !/^[a-f0-9]{64}$/.test(record.verifier) ||
      typeof record.binding !== 'string' || !/^[a-f0-9]{64}$/.test(record.binding) ||
      !Number.isSafeInteger(record.issuedAt) || Number(record.issuedAt) > time || time - Number(record.issuedAt) >= 300000 ||
      !timingSafeEqual(Buffer.from(record.binding, 'hex'), Buffer.from(binding, 'hex'))) throw new Error('Faucet sign-in expired.')
  const token = await json('https://github.com/login/oauth/access_token', { method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: config.clientId, client_secret: config.secret, code, redirect_uri: config.callback, code_verifier: record.verifier }) })
  if (typeof token.access_token !== 'string' || token.access_token.length > 4096 || /[\r\n]/.test(token.access_token) || token.token_type !== 'bearer')
    throw new Error('GitHub authentication unavailable.')
  const user = await json('https://api.github.com/user', { headers: { Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.access_token}`, 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'Shipyard-Faucet' } })
  const createdAt = typeof user.created_at === 'string' ? Date.parse(user.created_at) : NaN
  if (!Number.isSafeInteger(user.id) || Number(user.id) <= 0 || user.type !== 'User' || !Number.isSafeInteger(createdAt) ||
      createdAt < 0 || createdAt > time || time - createdAt < 30 * 86400000) throw new Error('GitHub account is not eligible.')
  const identity: FaucetGithubIdentity = { accountDigest: `0x${digest(`github-user:${user.id}`, config.identityKey)}`, githubCreatedAt: createdAt }
  const id = random()
  const jwt = await new SignJWT({ ...identity }).setProtectedHeader({ alg: 'HS256' }).setIssuer('shipyard:faucet')
    .setAudience(config.origin).setSubject(identity.accountDigest).setJti(id).setIssuedAt().setExpirationTime(`${lifetime}s`).sign(config.key)
  if (await storage().set(`shipyard:faucet:session:${digest(id, config.key)}`, identity.accountDigest, { nx: true, ex: lifetime }) !== 'OK')
    throw new Error('Durable faucet sign-in storage unavailable.')
  return jwt
}

export async function readFaucetGithubSession(token: string): Promise<FaucetGithubIdentity | null> {
  try {
    const config = configuration()
    if (token.length > 4096) return null
    const { payload } = await jwtVerify(token, config.key, { issuer: 'shipyard:faucet', audience: config.origin, algorithms: ['HS256'] })
    if (typeof payload.accountDigest !== 'string' || !/^0x[0-9a-f]{64}$/.test(payload.accountDigest) ||
        payload.sub !== payload.accountDigest || typeof payload.jti !== 'string' || !/^[a-f0-9]{64}$/.test(payload.jti) ||
        typeof payload.githubCreatedAt !== 'number' || !Number.isSafeInteger(payload.githubCreatedAt) || payload.githubCreatedAt < 0 ||
        Date.now() - payload.githubCreatedAt < 30 * 86400000) return null
    const stored = await storage().get(`shipyard:faucet:session:${digest(payload.jti, config.key)}`)
    return stored === payload.accountDigest ? { accountDigest: payload.accountDigest as `0x${string}`, githubCreatedAt: payload.githubCreatedAt } : null
  } catch { return null }
}

export async function revokeFaucetGithubSession(token: string) {
  const config = configuration()
  const { payload } = await jwtVerify(token, config.key, { issuer: 'shipyard:faucet', audience: config.origin, algorithms: ['HS256'] })
  if (typeof payload.jti !== 'string' || !/^[a-f0-9]{64}$/.test(payload.jti)) throw new Error('Invalid session.')
  await storage().del(`shipyard:faucet:session:${digest(payload.jti, config.key)}`)
}
