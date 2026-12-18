import { receiveMessage, type ReceiveResult } from './receiver'

export interface LocalDeliveryStatus {
  scope: 'local-inbox-demonstration-only'
  attempts: number
  result: ReceiveResult | null
}

/** In-process failure/retry exercise. No relay, wallet, callback execution or live
 * delivery claim. Authentication and durable replay admission remain with the
 * existing receiver dependencies. Unknown admission retries the same immutable
 * input; it never creates a fresh nonce or assumes an uncommitted write. */
export function createLocalDeliveryExercise(
  raw: unknown,
  dependencies: Parameters<typeof receiveMessage>[1]
) {
  // Plain bounded JSON is the fixture transport, not an invented protocol encoding.
  const snapshot = JSON.stringify(raw)
  if (typeof snapshot !== 'string' || new TextEncoder().encode(snapshot).length > 65536)
    throw new Error('Invalid local delivery fixture.')
  let attempts = 0, result: ReceiveResult | null = null, running = false
  const status = (): LocalDeliveryStatus => ({ scope: 'local-inbox-demonstration-only', attempts,
    result: result ? { ...result } : null })
  return {
    status,
    async deliver(): Promise<LocalDeliveryStatus> {
      if (running || attempts >= 3 || (result && result.status !== 'unknown')) return status()
      running = true
      attempts++
      try { result = await receiveMessage(JSON.parse(snapshot), dependencies) }
      finally { running = false }
      return status()
    }
  }
}
