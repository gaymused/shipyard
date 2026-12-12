import 'server-only'
import { getSupabaseAdmin } from '@/lib/supabase/server'
import { RequestError } from '@/lib/server/http'
import { parsePresentation, validatePresentationSchema } from '@/lib/applications/presentation'
import { checkedRuntimeSchema } from '@/lib/genlayer/validation'
import { isNetworkId } from '@/lib/genlayer/networks'
import { workspaceCommand, workspaceId } from './input'
import { inspectDeploymentHealth } from './deployment-health'
import { workspaceDatabaseError } from './authorize'

/** Both publishing URLs use the same review and runtime boundary. */
export async function publishConfiguredRelease(body: Record<string, unknown>, actor: string) {
  const command = workspaceCommand({ ...body, action: 'release' }, actor),
    workspace = workspaceId(body.workspaceId),
    deployment = workspaceId(body.deploymentId),
    revision = body.presentationRevision
  if (!Number.isInteger(revision) || Number(revision) < 1 || Number(revision) > 10000)
    throw new RequestError(400, 'Review a saved application configuration before publishing.')
  const db = getSupabaseAdmin(),
    context = await db.rpc('read_workspace_publishing_context', {
      p_workspace: workspace,
      p_actor: actor,
      p_deployment: deployment
    })
  workspaceDatabaseError(context.error)
  // Never substitute another version for the publisher's reviewed actions.
  if (!context.data.presentation || context.data.presentation.revision !== revision)
    throw new RequestError(409, 'Application information changed. Review its configuration again.')
  const target = context.data.deployment
  if (!isNetworkId(target.network) || target.network === 'localnet')
    throw new RequestError(400, 'Choose a supported recorded deployment.')
  try {
    validatePresentationSchema(
      parsePresentation(context.data.presentation.presentation),
      checkedRuntimeSchema(target.schema)
    )
  } catch {
    throw new RequestError(
      400,
      'Review the saved actions against this deployment’s runtime schema.'
    )
  }
  const health = await inspectDeploymentHealth(target)
  if (health.status !== 'matched')
    throw new RequestError(
      409,
      `Publication paused. Environment: ${health.environment}; source: ${health.source}; schema: ${health.schema}. Refresh deployment evidence before publishing.`
    )
  const result = await db.rpc('publish_configured_workspace_release', {
    ...command.args,
    p_presentation_revision: revision,
    p_checked_at: health.checkedAt
  })
  if (result.error?.code === '23505')
    throw new RequestError(409, 'This release label already exists. Choose a new label.')
  workspaceDatabaseError(result.error)
  return result.data
}
