import { NextRequest, NextResponse } from 'next/server'
import { getSupabaseAdmin } from '@/lib/supabase/server'
import { RequestError, safeRequestError } from '@/lib/server/http'
import { workspaceId } from '@/lib/workspaces/input'
import {
  historyCursor,
  readHistoryCursor,
  type HistoryScope
} from '@/lib/workspaces/history-cursor'
import {
  authorizeWorkspace,
  privateWorkspaceHeaders as headers,
  workspaceDatabaseError
} from '@/lib/workspaces/authorize'

export async function GET(req: NextRequest) {
  try {
    const actor = await authorizeWorkspace(req, false, 'history'),
      workspace = workspaceId(req.nextUrl.searchParams.get('workspaceId'))
    const section = req.nextUrl.searchParams.get('section') ?? 'audit'
    if (!['audit', 'releases', 'incident'].includes(section))
      throw new RequestError(400, 'Choose workspace activity, releases, or incident history.')
    const incident =
      section === 'incident' ? workspaceId(req.nextUrl.searchParams.get('incidentId')) : null
    const scope: HistoryScope = {
      actor,
      workspace,
      section: section as HistoryScope['section'],
      incident
    }
    const cursor = await readHistoryCursor(req.nextUrl.searchParams.get('cursor'), scope)
    const result = await getSupabaseAdmin().rpc('read_workspace_history_page', {
      p_workspace: workspace,
      p_actor: actor,
      p_section: section,
      p_incident: incident,
      p_snapshot: cursor.snapshot,
      p_before: cursor.before,
      p_limit: 50
    })
    workspaceDatabaseError(result.error)
    const data = result.data
    return NextResponse.json(
      {
        ...data,
        nextCursor: data.hasMore
          ? await historyCursor(scope, data.snapshot, data.nextBefore)
          : null,
        workspaceId: workspace,
        incidentId: incident
      },
      { headers }
    )
  } catch (cause) {
    const error = safeRequestError(cause)
    return NextResponse.json({ error: error.error }, { status: error.status, headers })
  }
}
