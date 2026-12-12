import 'server-only'

/** Verify the exact received bytes before parsing JSON. The receiver must then
 * atomically deduplicate the delivery ID in its own durable store. */
export async function verifyWebhookSignature(
  body: Uint8Array<ArrayBuffer>,
  header: string | null,
  secret: string,
  now = Date.now()
): Promise<boolean> {
  if (
    body.length > 16384 ||
    !Number.isFinite(now) ||
    !header ||
    header.length > 110 ||
    !/^whsec_[A-Za-z0-9_-]{43}$/.test(secret)
  )
    return false
  const match = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/.exec(header)
  if (!match || Math.abs(now / 1000 - Number(match[1])) > 300) return false
  try {
    const bytes = Uint8Array.from(
      atob(secret.slice(6).replaceAll('-', '+').replaceAll('_', '/')),
      (char) => char.charCodeAt(0)
    )
    if (bytes.length !== 32) return false
    const key = await crypto.subtle.importKey(
      'raw',
      bytes,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    )
    const prefix = new TextEncoder().encode(match[1] + '.')
    const message = new Uint8Array(prefix.length + body.length)
    message.set(prefix)
    message.set(body, prefix.length)
    const signature = Uint8Array.from(match[2].match(/../g)!, (hex) => parseInt(hex, 16))
    return crypto.subtle.verify('HMAC', key, signature, message)
  } catch {
    return false
  }
}
