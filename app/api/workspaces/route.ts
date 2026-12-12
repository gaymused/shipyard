import { requestOrigin } from '@/lib/server/origin'
import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { getSupabaseAdmin, isSupabaseConfigured } from '@/lib/supabase/server'
import { getClientIp, rateLimit } from '@/lib/ratelimit'
import { readJsonBody, RequestError, safeRequestError } from '@/lib/server/http'
import { workspaceCommand, workspaceId } from '@/lib/workspaces/input'
import { publishConfiguredRelease } from '@/lib/workspaces/publish-release'

const headers = { 'Cache-Control': 'private, no-store' }
async function authorize(req: NextRequest, write: boolean) {
  const session = await getSession()
  if (!session?.address) throw new RequestError(401, 'Sign in with your wallet to open workspaces.')
  if (write && req.headers.get('origin') !== requestOrigin(req))
    throw new RequestError(403, 'Workspace updates must originate from this application.')
  if (!isSupabaseConfigured()) throw new RequestError(503, 'Workspace records are not configured.')
  const limit = await rateLimit(
    `workspaces:${write ? 'write' : 'read'}:${session.address}:${getClientIp(req)}`,
    write ? 30 : 90,
    60,
    { requireDurable: process.env.NODE_ENV === 'production' }
  )
  if (!limit.allowed)
    throw new RequestError(
      limit.unavailable ? 503 : 429,
      'Workspace requests are temporarily limited. Retry later.'
    )
  return session.address.toLowerCase()
}
function databaseError(error: { code?: string } | null) {
  if (!error) return
  if (error.code === '42501')
    throw new RequestError(403, 'This workspace action is unavailable for your wallet.')
  if (error.code === '23505')
    throw new RequestError(409, 'This release label already exists. Choose a new label.')
  if (error.code === '22023')
    throw new RequestError(
      400,
      'Check the workspace limits, release information, membership, and source-matched deployment.'
    )
  throw new Error('Workspace records unavailable')
}
export async function GET(req: NextRequest) {
  try {
    const actor = await authorize(req, false)
    const workspace = req.nextUrl.searchParams.get('workspaceId')
    const release = req.nextUrl.searchParams.get('releaseId')
    if (release && !workspace) throw new RequestError(400, 'Choose a workspace for this release.')
    const { data, error } = await getSupabaseAdmin().rpc(
      release
        ? 'read_workspace_release_source'
        : workspace
          ? 'read_wallet_workspace'
          : 'list_wallet_workspaces',
      release
        ? { p_workspace: workspaceId(workspace), p_actor: actor, p_release: workspaceId(release) }
        : workspace
          ? { p_workspace: workspaceId(workspace), p_actor: actor }
          : { p_actor: actor }
    )
    databaseError(error)
    if (workspace && !release) {
      const publishers = [
        data.workspace.owner,
        ...data.members
          .filter((member: { role: string }) => member.role === 'editor')
          .map((member: { wallet: string }) => member.wallet.toLowerCase())
      ]
      const deployments = await getSupabaseAdmin()
        .from('contract_deployments')
        .select(
          'id,address,environment_id,source_hash,confirmed_at,consensus_environments!inner(network)'
        )
        .in('deployer_wallet', publishers)
        .eq('source_matched', true)
        .order('confirmed_at', { ascending: false })
        .limit(50)
      if (deployments.error) throw new Error('Workspace deployments unavailable')
      return NextResponse.json({ ...data, deployments: deployments.data ?? [] }, { headers })
    }
    return NextResponse.json(workspace ? data : { workspaces: data }, { headers })
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
export async function POST(req: NextRequest) {
  try {
    const actor = await authorize(req, true)
    const body = await readJsonBody(req, 49152)
    if (body.action === 'release') {
      const id = await publishConfiguredRelease(body, actor)
      return NextResponse.json({ id }, { status: 201, headers })
    }
    const command = workspaceCommand(body, actor)
    const { data, error } = await getSupabaseAdmin().rpc(command.fn, command.args)
    databaseError(error)
    return NextResponse.json({ id: data }, { status: 201, headers })
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
