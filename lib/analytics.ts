// Optional first-party analytics. Client events never establish chain evidence.
// Session attribution, when present, is derived by the server from its cookie.
import { analyticsEvent } from './analytics/event-policy'

const SESSION_KEY = 'shipyard:session_id'

function getSessionId(): string | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    let id = sessionStorage.getItem(SESSION_KEY)
    if (!id) {
      id = crypto.randomUUID()
      sessionStorage.setItem(SESSION_KEY, id)
    }
    return id
  } catch {
    return undefined
  }
}


export function track(event: string, properties?: Record<string, unknown>) {
  if (typeof window === 'undefined') return
  void send(event, properties)
}

async function send(event: string, properties?: Record<string, unknown>) {

  // Lift the columns that have dedicated fields; everything else goes to metadata.
  const { network, template_id, contract_address, ...rest } =
    (properties ?? {}) as Record<string, unknown>

  const candidate = {
    event,
    session_id: getSessionId(),
    network: typeof network === 'string' ? network : undefined,
    template_id: typeof template_id === 'string' ? template_id : undefined,
    contract_address: typeof contract_address === 'string' ? contract_address : undefined,
    metadata: rest,
  }
  const sanitized = analyticsEvent(candidate)
  if (!sanitized) return
  const payload = { event, session_id:sanitized.session_id, network:sanitized.network, template_id:sanitized.template_id, metadata:sanitized.metadata }

  try {
    const body = JSON.stringify(payload)
    // sendBeacon survives page navigation; fall back to keepalive fetch.
    if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
      navigator.sendBeacon('/api/analytics/event', new Blob([body], { type: 'application/json' }))
    } else {
      fetch('/api/analytics/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => {})
    }
  } catch {
    // analytics must never break the app
  }
}
