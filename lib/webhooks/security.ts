import 'server-only'
const encoder = new TextEncoder()
function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}
function decode(value: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid encrypted webhook configuration.')
  const raw = atob(value.replaceAll('-', '+').replaceAll('_', '/'))
  const bytes = Uint8Array.from(raw, (char) => char.charCodeAt(0))
  if (base64url(bytes) !== value) throw new Error('Invalid encrypted webhook configuration.')
  return bytes
}
export function signingSecret(): string {
  return 'whsec_' + base64url(crypto.getRandomValues(new Uint8Array(32)))
}
async function encryptionKey(value: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(value)) throw new Error('Webhook encryption is not configured.')
  const bytes = decode(value)
  if (bytes.length !== 32) throw new Error('Webhook encryption is not configured.')
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
}
export async function encryptSecret(
  secret: string,
  workspace: string,
  master: string
): Promise<string> {
  if (!/^whsec_[A-Za-z0-9_-]{43}$/.test(secret)) throw new Error('Invalid webhook signing secret.')
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: encoder.encode('shipyard-webhook-secret:v1:' + workspace)
    },
    await encryptionKey(master),
    encoder.encode(secret)
  )
  return 'v1.' + base64url(iv) + '.' + base64url(new Uint8Array(encrypted))
}
export async function decryptSecret(
  value: string,
  workspace: string,
  master: string
): Promise<string> {
  const [version, iv, payload, ...rest] = value.split('.')
  if (
    version !== 'v1' ||
    !iv ||
    !payload ||
    rest.length ||
    decode(iv).length !== 12 ||
    value.length > 1024
  )
    throw new Error('Invalid encrypted webhook configuration.')
  const decrypted = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: decode(iv),
      additionalData: encoder.encode('shipyard-webhook-secret:v1:' + workspace)
    },
    await encryptionKey(master),
    decode(payload)
  )
  const secret = new TextDecoder('utf-8', { fatal: true }).decode(decrypted)
  if (!/^whsec_[A-Za-z0-9_-]{43}$/.test(secret))
    throw new Error('Invalid encrypted webhook configuration.')
  return secret
}
export async function signDelivery(
  secret: string,
  body: string,
  timestamp: number
): Promise<string> {
  if (
    !/^whsec_[A-Za-z0-9_-]{43}$/.test(secret) ||
    !Number.isSafeInteger(timestamp) ||
    timestamp < 0
  )
    throw new Error('Invalid webhook signing input.')
  const key = await crypto.subtle.importKey(
    'raw',
    decode(secret.slice(6)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(timestamp + '.' + body))
  return (
    't=' +
    timestamp +
    ',v1=' +
    Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('')
  )
}
export function receiverOrigins(value: string): Set<string> {
  const entries = value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
  if (!entries.length || entries.length > 20)
    throw new Error('Webhook receivers are not configured.')
  return new Set(
    entries.map((entry) => {
      const url = new URL(entry)
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        url.pathname !== '/' ||
        url.origin === 'null'
      )
        throw new Error('Webhook receivers are not configured.')
      return url.origin
    })
  )
}
export function receiverEndpoint(value: unknown, origins: Set<string>): string {
  if (typeof value !== 'string' || value.length > 2048)
    throw new Error('Choose a registered HTTPS receiver.')
  const url = new URL(value)
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !origins.has(url.origin)
  )
    throw new Error(
      'Choose a registered HTTPS receiver without credentials, query parameters, or fragments.'
    )
  return url.href
}
export function retryDelay(value: string | null, now = Date.now()): number | null {
  if (!value || value.length > 100) return null
  const seconds = /^\d{1,8}$/.test(value) ? Number(value) : (Date.parse(value) - now) / 1000
  return Number.isFinite(seconds) ? Math.min(86400, Math.max(0, Math.ceil(seconds))) : null
}
