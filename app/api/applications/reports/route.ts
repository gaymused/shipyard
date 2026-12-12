import { requestOrigin } from '@/lib/server/origin'
import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
import { readJsonBody, RequestError, safeRequestError } from '@/lib/server/http'
import { workspaceId } from '@/lib/workspaces/input'
const headers = { 'Cache-Control': 'private, no-store' }
async function authorize(req: NextRequest, write: boolean) {
  const session = await getSession()
  if (!session?.address)
    throw new RequestError(401, 'Sign in with your wallet to manage application reports.')
  if (write && req.headers.get('origin') !== requestOrigin(req))
    throw new RequestError(403, 'Submit reports from this application.')
  if (!isSupabaseConfigured())
    throw new RequestError(503, 'Application reports are not configured.')
  const quota = await rateLimit(
    `application-reports:${write ? 'write' : 'read'}:${session.address}:${getClientIp(req)}`,
    write ? 12 : 60,
    60,
    { requireDurable: process.env.NODE_ENV === 'production' }
  )
  if (!quota.allowed)
    throw new RequestError(
      quota.unavailable ? 503 : 429,
      'Report requests are temporarily limited. Retry later.'
    )
  return {
    actor: session.address.toLowerCase(),
    chain: session.verification === 'contract' ? session.chainId : null
  }
}
function dbError(error: { code?: string } | null) {
  if (!error) return
  if (error.code === '42501')
    throw new RequestError(403, 'This report or action is unavailable for your wallet.')
  if (['PT409', '23505'].includes(error.code ?? ''))
    throw new RequestError(409, 'A report already exists or changed. Reload before continuing.')
  if (['22023', '23514'].includes(error.code ?? ''))
    throw new RequestError(400, 'Check report fields, active report status and submission limits.')
  throw new Error('Application reports unavailable')
}
export async function GET(req: NextRequest) {
  try {
    const session = await authorize(req, false),
      deployment = workspaceId(req.nextUrl.searchParams.get('deploymentId'))
    const result = await getSupabaseAdmin().rpc('read_application_reports', {
      p_deployment: deployment,
      p_actor: session.actor,
      p_chain: session.chain
    })
    dbError(result.error)
    return NextResponse.json(result.data, { headers })
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
export async function POST(req: NextRequest) {
  try {
    const session = await authorize(req, true),
      body = await readJsonBody(req, 12288)
    const allowed =
      body.action === 'file'
        ? ['action', 'deploymentId', 'category', 'details']
        : ['action', 'reportId', 'revision', 'message']
    if (Object.keys(body).some((key) => !allowed.includes(key)))
      throw new RequestError(400, 'Unsupported report fields.')
    const message = body.action === 'file' ? body.details : body.message
    if (
      typeof message !== 'string' ||
      message.length > 2000 ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(message) ||
      message.trim().length < (body.action === 'file' ? 10 : 1)
    )
      throw new RequestError(
        400,
        'Provide a factual explanation of up to 2,000 characters. Do not include secrets or private personal information.'
      )
    let result
    if (body.action === 'file') {
      if (
        !['misleading-description', 'impersonation', 'spam', 'unsafe-action', 'other'].includes(
          String(body.category)
        )
      )
        throw new RequestError(400, 'Choose a supported report category.')
      result = await getSupabaseAdmin().rpc('file_application_report', {
        p_deployment: workspaceId(body.deploymentId),
        p_actor: session.actor,
        p_category: body.category,
        p_details: message,
        p_chain: session.chain
      })
    } else {
      if (
        !['withdraw', 'respond', 'resolve', 'dismiss'].includes(String(body.action)) ||
        !Number.isSafeInteger(body.revision) ||
        Number(body.revision) < 1 ||
        Number(body.revision) >= 1000
      )
        throw new RequestError(400, 'Choose a supported report action and its current revision.')
      result = await getSupabaseAdmin().rpc('update_application_report', {
        p_report: workspaceId(body.reportId),
        p_actor: session.actor,
        p_revision: body.revision,
        p_action: body.action,
        p_message: message,
        p_chain: session.chain
      })
    }
    dbError(result.error)
    return NextResponse.json(
      { id: result.data },
      { status: body.action === 'file' ? 201 : 200, headers }
    )
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
