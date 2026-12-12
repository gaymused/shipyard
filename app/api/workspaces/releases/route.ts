import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase/server'
import { readJsonBody, RequestError, safeRequestError } from '@/lib/server/http'
import { workspaceId } from '@/lib/workspaces/input'
import { publishConfiguredRelease } from '@/lib/workspaces/publish-release'
import {
  authorizeWorkspace,
  privateWorkspaceHeaders as headers,
  workspaceDatabaseError
} from '@/lib/workspaces/authorize'

export async function GET(req: NextRequest) {
  try {
    const actor = await authorizeWorkspace(req, false, 'releases'),
      workspace = workspaceId(req.nextUrl.searchParams.get('workspaceId')),
      deployment = req.nextUrl.searchParams.get('deploymentId'),
      release = req.nextUrl.searchParams.get('releaseId')
    if (Boolean(deployment) === Boolean(release))
      throw new RequestError(400, 'Choose one deployment to review or one release to open.')
    const result = await getSupabaseAdmin().rpc(
      release ? 'read_workspace_release_experience' : 'read_workspace_publishing_context',
      {
        p_workspace: workspace,
        p_actor: actor,
        ...(release
          ? { p_release: workspaceId(release) }
          : { p_deployment: workspaceId(deployment) })
      }
    )
    workspaceDatabaseError(result.error)
    return NextResponse.json(result.data, { headers })
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await authorizeWorkspace(req, true, 'releases'),
      body = await readJsonBody(req, 49152),
      id = await publishConfiguredRelease(body, actor)
    return NextResponse.json({ id }, { status: 201, headers })
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
