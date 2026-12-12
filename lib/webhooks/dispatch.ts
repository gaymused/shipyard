import 'server-only'
import { getSupabaseAdmin } from '@/lib/supabase/server'
import { webhookConfiguration } from './config'
import { decryptSecret, receiverEndpoint, retryDelay, signDelivery } from './security'

export type Delivery = {
  id: string
  webhook_id: string
  workspace_id: string
  lease_token: string
  topic: string
  payload: Record<string, unknown>
  lease_until: string
}
type Outcome = {
  outcome:
    | 'delivered'
    | 'http-retry'
    | 'http-rejected'
    | 'network-error'
    | 'configuration-unavailable'
    | 'subscription-unavailable'
    | 'subscription-paused'
  status: number | null
  delay?: number | null
}

/** The request is at least once. The stable delivery ID is the receiver's
 * idempotency key; neither network timeouts nor lost acknowledgements prove
 * that a receiver did not process an earlier attempt. */
export async function deliverWebhook(
  delivery: Delivery,
  subscription: {
    endpoint: string
    encrypted_secret: string | null
    paused: boolean
    removed_at: string | null
  },
  configuration: NonNullable<ReturnType<typeof webhookConfiguration>>,
  send: typeof fetch = fetch
): Promise<Outcome> {
  if (subscription.removed_at || !subscription.encrypted_secret)
    return { outcome: 'subscription-unavailable', status: null }
  if (subscription.paused) return { outcome: 'subscription-paused', status: null, delay: 60 }
  if (
    !Number.isFinite(Date.parse(delivery.lease_until)) ||
    Date.parse(delivery.lease_until) < Date.now() + 10000
  )
    return { outcome: 'configuration-unavailable', status: null }
  let endpoint: string, secret: string
  try {
    endpoint = receiverEndpoint(subscription.endpoint, configuration.origins)
    secret = await decryptSecret(
      subscription.encrypted_secret,
      delivery.workspace_id,
      configuration.master
    )
  } catch {
    return { outcome: 'configuration-unavailable', status: null }
  }
  try {
    const body = JSON.stringify({ ...delivery.payload, id: delivery.id })
    if (new TextEncoder().encode(body).length > 16384)
      return { outcome: 'configuration-unavailable', status: null }
    const timestamp = Math.floor(Date.now() / 1000)
    const response = await send(endpoint, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(6000),
      headers: {
        'Content-Type': 'application/json',
        'Shipyard-Delivery-Id': delivery.id,
        'Idempotency-Key': delivery.id,
        'Shipyard-Event': delivery.topic,
        'Shipyard-Signature': await signDelivery(secret, body, timestamp)
      },
      body
    })
    const status = response.status
    const delay = retryDelay(response.headers.get('retry-after'))
    // Never retain a response body. Receivers can return arbitrarily large,
    // sensitive or hostile content; only the HTTP outcome is relevant here.
    await response.body?.cancel().catch(() => {})
    return {
      status,
      delay,
      outcome:
        status >= 200 && status < 300
          ? 'delivered'
          : [408, 425, 429].includes(status) || status >= 500
            ? 'http-retry'
            : 'http-rejected'
    }
  } catch {
    return { outcome: 'network-error', status: null }
  }
}

export async function dispatchWebhooks() {
  const configuration = webhookConfiguration()
  if (!configuration) return { enabled: false, claimed: 0, delivered: 0, deferred: 0 }
  const db = getSupabaseAdmin()
  const claimed = await db.rpc('claim_workspace_webhook_deliveries', { p_limit: 10 })
  if (claimed.error) throw new Error('Webhook queue unavailable')
  const deliveries = (claimed.data ?? []) as Delivery[]
  const totals = { enabled: true, claimed: deliveries.length, delivered: 0, deferred: 0 }
  // Keep outbound concurrency bounded. Recheck the remaining lease immediately
  // before every send: slow storage calls must never authorize a late request.
  let failed = false
  for (let index = 0; index < deliveries.length; index += 2) {
    const outcomes = await Promise.allSettled(
      deliveries.slice(index, index + 2).map(async (delivery) => {
        const subscription = await db
          .from('workspace_webhooks')
          .select('endpoint,encrypted_secret,paused,removed_at')
          .eq('id', delivery.webhook_id)
          .eq('workspace_id', delivery.workspace_id)
          .maybeSingle()
        if (subscription.error) throw new Error('Webhook subscription unavailable')
        const result: Outcome = subscription.data
          ? await deliverWebhook(delivery, subscription.data, configuration)
          : { outcome: 'subscription-unavailable', status: null }
        const finished = await db.rpc('finish_workspace_webhook_delivery', {
          p_id: delivery.id,
          p_token: delivery.lease_token,
          p_outcome: result.outcome,
          p_status: result.status,
          p_delay: result.delay ?? null
        })
        if (finished.error) throw new Error('Webhook acknowledgement unavailable')
        if (finished.data === true && result.outcome === 'delivered') totals.delivered++
        else totals.deferred++
      })
    )
    failed ||= outcomes.some((result) => result.status === 'rejected')
  }
  if (failed) throw new Error('One or more webhook acknowledgements remain unresolved')
  return totals
}
