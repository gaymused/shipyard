import { requestOrigin } from '@/lib/server/origin'
import 'server-only'
import type { NextRequest } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { isSupabaseConfigured } from '@/lib/supabase/server'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
import { RequestError } from '@/lib/server/http'

export const privateWorkspaceHeaders = { 'Cache-Control': 'private, no-store' }
export async function authorizeWorkspace(req: NextRequest, write: boolean, feature: string) {
  const session = await getSession()
  if (!session?.address)
    throw new RequestError(401, 'Sign in with your wallet to open workspace operations.')
  if (write && req.headers.get('origin') !== requestOrigin(req))
    throw new RequestError(403, 'Workspace updates must originate from this application.')
  if (!isSupabaseConfigured())
    throw new RequestError(503, 'Workspace operations are not configured.')
  const quota = await rateLimit(
    `workspace-${feature}:${session.address}:${getClientIp(req)}`,
    write ? 30 : 90,
    60,
    { requireDurable: process.env.NODE_ENV === 'production' }
  )
  if (!quota.allowed)
    throw new RequestError(
      quota.unavailable ? 503 : 429,
      'Workspace operations are temporarily limited. Retry later.'
    )
  return session.address.toLowerCase()
}
export function workspaceDatabaseError(error: { code?: string } | null) {
  if (!error) return
  if (error.code === '42501')
    throw new RequestError(403, 'This workspace operation is unavailable for your wallet.')
  if (error.code === '40001' || error.code === 'PT409')
    throw new RequestError(409, 'This record changed. Reload it before updating.')
  if (['22023', '23514', '23502'].includes(error.code ?? ''))
    throw new RequestError(
      400,
      'Check the workspace, record limits, linked evidence, and current publisher assignment.'
    )
  throw new Error('Workspace operation unavailable')
}
