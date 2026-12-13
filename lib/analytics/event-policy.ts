import { isNetworkId } from '@/lib/genlayer/networks'

const events = new Set([
  'page_viewed',
  'ai_generation_started',
  'ai_generation_succeeded',
  'ai_generation_failed',
  'application_saved',
  'registry_searched',
  'read_method_succeeded',
  'read_method_failed',
  'builders_viewed',
  'contract_loaded',
  'contract_cleared',
  'template_selected',
  'network_selected',
  'faucet_opened',
  'deployment_started',
  'deployment_succeeded',
  'deployment_pending',
  'deployment_failed',
  'read_method_called',
  'write_method_succeeded',
  'contract_verified',
  'contract_forked',
])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const methods = new Set(['file', 'paste', 'generate', 'handoff'])
const difficulties = new Set(['beginner', 'intermediate', 'advanced'])
export function safeAnalyticsPath(value: unknown): string | null {
  if (
    typeof value !== 'string' ||
    value.length > 8192 ||
    !value.startsWith('/') ||
    value.startsWith('//')
  )
    return null
  const path = value.split(/[?#]/, 1)[0]
  if (path.startsWith('/admin/')) return '/admin'
  if (/^\/interact\/[^/]+\/?$/.test(path)) return '/interact/:address'
  if (/^\/builders\/[^/]+\/?$/.test(path)) return '/builders/:address'
  if (/^\/workspaces\/[^/]+(?:\/.*)?$/.test(path)) return '/workspaces/:id'
  if (/^\/blog\/[^/]+\/?$/.test(path)) return '/blog/:slug'
  return [
    '/',
    '/dashboard',
    '/saved',
    '/workspaces',
    '/help',
    '/status',
    '/settings',
    '/registry',
    '/builders',
    '/history',
    '/deploy',
    '/compare',
    '/templates',
    '/handoff',
    '/skills',
    '/admin',
    '/privacy',
    '/terms',
    '/blog',
    '/design-system',
  ].includes(path)
    ? path
    : '/other'
}
export function analyticsEvent(body: Record<string, unknown>) {
  if (typeof body.event !== 'string' || !events.has(body.event)) return null
  const input =
    body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)
      ? (body.metadata as Record<string, unknown>)
      : {}
  const metadata: Record<string, string | boolean | number> = {}
  const path = safeAnalyticsPath(input.path)
  if (body.event === 'page_viewed' && path) metadata.path = path
  if (body.event === 'page_viewed' && typeof input.referrer === 'string') {
    const source = safeReferrer(input.referrer)
    if (source) metadata.referrer = source
  }
  if (typeof input.method === 'string' && methods.has(input.method)) metadata.method = input.method
  if (typeof input.difficulty === 'string' && difficulties.has(input.difficulty))
    metadata.difficulty = input.difficulty
  if (typeof input.has_errors === 'boolean') metadata.has_errors = input.has_errors
  if (
    typeof input.duration_ms === 'number' &&
    Number.isFinite(input.duration_ms) &&
    input.duration_ms >= 0 &&
    input.duration_ms <= 86_400_000
  )
    metadata.duration_ms = Math.round(input.duration_ms)
  // Source, prompts, RPC errors, URLs, address claims, and arbitrary nested data
  // have no place in anonymous analytics metadata.
  return {
    event_name: body.event,
    session_id:
      typeof body.session_id === 'string' && UUID.test(body.session_id) ? body.session_id : null,
    network: isNetworkId(body.network) ? body.network : null,
    template_id:
      typeof body.template_id === 'string' && /^[a-z0-9-]{1,80}$/.test(body.template_id)
        ? body.template_id
        : null,
    contract_address: null,
    metadata,
  }
}

/** Store only a bounded host, never a full referring URL or private query string. */
export function safeReferrer(value: string): string | null {
  if (value === 'direct' || value === 'internal') return value
  try {
    const url = new URL(value.includes('://') ? value : `https://${value}`)
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null
    const host = url.hostname.toLowerCase().replace(/^www\./, '')
    if (!/^[a-z0-9.-]{1,253}$/.test(host) || !host.includes('.') || /^[\d.]+$/.test(host)) return null
    return host === 'genshipyard.com' ? 'internal' : host
  } catch { return null }
}
