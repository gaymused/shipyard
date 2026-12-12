import { requestOrigin } from '@/lib/server/origin'
import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
import { readJsonBody, RequestError, safeRequestError } from '@/lib/server/http'
import { workspaceId } from '@/lib/workspaces/input'
import { webhookConfiguration } from '@/lib/webhooks/config'
import { signingSecret, encryptSecret, receiverEndpoint } from '@/lib/webhooks/security'

const headers = { 'Cache-Control': 'private, no-store' }
const topics = [
  'release.published',
  'transaction.finalized',
  'transaction.failed',
  'transaction.cancelled'
]
async function authorize(req: NextRequest, write: boolean) {
  const session = await getSession()
  if (!session?.address) throw new RequestError(401, 'Sign in to manage workspace notifications.')
  if (write && req.headers.get('origin') !== requestOrigin(req))
    throw new RequestError(403, 'Notification updates must originate from this application.')
  if (!isSupabaseConfigured())
    throw new RequestError(503, 'Workspace notifications are unavailable.')
  const quota = await rateLimit(
    `workspace-webhooks:${session.address}:${getClientIp(req)}`,
    write ? 20 : 90,
    60,
    { requireDurable: process.env.NODE_ENV === 'production' }
  )
  if (!quota.allowed)
    throw new RequestError(
      quota.unavailable ? 503 : 429,
      'Notification requests are temporarily limited.'
    )
  return session.address.toLowerCase()
}
function databaseError(error: { code?: string } | null) {
  if (!error) return
  if (error.code === '42501')
    throw new RequestError(403, 'This notification action is unavailable for your wallet.')
  if (['22023', '23514', '23502'].includes(error.code ?? ''))
    throw new RequestError(
      400,
      'Check the notification settings, delivery state, and workspace limits.'
    )
  throw new Error('Workspace notifications unavailable')
}
export async function GET(req: NextRequest) {
  try {
    const actor = await authorize(req, false),
      workspace = workspaceId(req.nextUrl.searchParams.get('workspaceId'))
    const result = await getSupabaseAdmin().rpc('read_workspace_webhooks', {
      p_workspace: workspace,
      p_actor: actor
    })
    databaseError(result.error)
    const configuration = webhookConfiguration()
    return NextResponse.json(
      {
        ...result.data,
        enabled: !!configuration,
        receiverOrigins: configuration ? [...configuration.origins] : []
      },
      { headers }
    )
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
export async function POST(req: NextRequest) {
  try {
    const actor = await authorize(req, true),
      body = await readJsonBody(req, 4096)
    if (
      Object.keys(body).some(
        (key) => !['action', 'workspaceId', 'id', 'label', 'endpoint', 'topics'].includes(key)
      )
    )
      throw new RequestError(400, 'Use the supported notification settings.')
    const workspace = workspaceId(body.workspaceId),
      action = String(body.action)
    if (!['create', 'pause', 'resume', 'remove', 'retry'].includes(action))
      throw new RequestError(400, 'Choose a supported notification action.')
    const configuration = webhookConfiguration()
    if (['create', 'resume', 'retry'].includes(action) && !configuration)
      throw new RequestError(
        503,
        'Webhook delivery is not configured. Existing history remains available.'
      )
    let secret: string | null = null,
      encrypted: string | null = null,
      endpoint: string | null = null
    if (action === 'create') {
      if (
        typeof body.label !== 'string' ||
        !body.label.trim() ||
        body.label.length > 80 ||
        /[\u0000-\u001f\u007f]/.test(body.label) ||
        !Array.isArray(body.topics) ||
        body.topics.length < 1 ||
        body.topics.length > 4 ||
        new Set(body.topics).size !== body.topics.length ||
        body.topics.some((topic) => typeof topic !== 'string' || !topics.includes(topic))
      )
        throw new RequestError(400, 'Provide a receiver name and supported event choices.')
      try {
        endpoint = receiverEndpoint(body.endpoint, configuration!.origins)
      } catch {
        throw new RequestError(
          400,
          'Choose a registered HTTPS receiver without credentials, query parameters, or fragments.'
        )
      }
      secret = signingSecret()
      encrypted = await encryptSecret(secret, workspace, configuration!.master)
    }
    const result = await getSupabaseAdmin().rpc('manage_workspace_webhook', {
      p_workspace: workspace,
      p_actor: actor,
      p_action: action,
      p_id: action === 'create' ? null : workspaceId(body.id),
      p_label: action === 'create' ? String(body.label).trim() : null,
      p_endpoint: endpoint,
      p_secret: encrypted,
      p_topics: action === 'create' ? body.topics : null
    })
    databaseError(result.error)
    return NextResponse.json(
      { id: result.data, ...(secret ? { signingSecret: secret } : {}) },
      { status: action === 'create' ? 201 : 200, headers }
    )
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
