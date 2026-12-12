import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase/server'
import { readJsonBody, safeRequestError } from '@/lib/server/http'
import { workspaceId } from '@/lib/workspaces/input'
import { incidentCommand } from '@/lib/workspaces/operations-input'
import {
  authorizeWorkspace,
  privateWorkspaceHeaders as headers,
  workspaceDatabaseError
} from '@/lib/workspaces/authorize'

export async function GET(req: NextRequest) {
  try {
    const actor = await authorizeWorkspace(req, false, 'incidents')
    const { data, error } = await getSupabaseAdmin().rpc('read_workspace_incidents', {
      p_workspace: workspaceId(req.nextUrl.searchParams.get('workspaceId')),
      p_actor: actor
    })
    workspaceDatabaseError(error)
    return NextResponse.json(data, { headers })
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
export async function POST(req: NextRequest) {
  try {
    const actor = await authorizeWorkspace(req, true, 'incidents')
    const command = incidentCommand(await readJsonBody(req, 12288), actor)
    const { data, error } = await getSupabaseAdmin().rpc(command.fn, command.args)
    workspaceDatabaseError(error)
    return NextResponse.json(
      { id: data },
      { status: command.fn === 'create_workspace_incident' ? 201 : 200, headers }
    )
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
