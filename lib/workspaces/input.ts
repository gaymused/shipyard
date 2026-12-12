import { isAddress } from 'viem'
import { RequestError } from '@/lib/server/http'

export function workspaceId(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  )
    throw new RequestError(400, 'Choose a valid workspace, application, release, or deployment.')
  return value.toLowerCase()
}
function text(value: unknown, label: string, max: number, required = false) {
  if (
    typeof value !== 'string' ||
    value.length > max ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value) ||
    (required && !value.trim())
  )
    throw new RequestError(
      400,
      `${label} must be ${required ? 'nonempty text' : 'text'} up to ${max} characters.`
    )
  return value.trim()
}
export function workspaceCommand(body: Record<string, unknown>, actor: string) {
  if (body.action === 'create')
    return {
      fn: 'create_wallet_workspace',
      args: { p_actor: actor, p_name: text(body.name, 'Workspace name', 120, true) }
    }
  const p_workspace = workspaceId(body.workspaceId)
  if (body.action === 'member') {
    if (
      typeof body.wallet !== 'string' ||
      !isAddress(body.wallet) ||
      !['editor', 'viewer', 'remove'].includes(String(body.role))
    )
      throw new RequestError(400, 'Choose a valid wallet and member role.')
    return {
      fn: 'change_workspace_member',
      args: { p_workspace, p_actor: actor, p_wallet: body.wallet.toLowerCase(), p_role: body.role }
    }
  }
  if (body.action === 'application')
    return {
      fn: 'create_workspace_application',
      args: {
        p_workspace,
        p_actor: actor,
        p_name: text(body.name, 'Application name', 120, true),
        p_description: text(body.description, 'Description', 4000)
      }
    }
  if (body.action === 'release')
    return {
      fn: 'publish_workspace_release',
      args: {
        p_workspace,
        p_actor: actor,
        p_application: workspaceId(body.applicationId),
        p_deployment: workspaceId(body.deploymentId),
        p_label: text(body.label, 'Release label', 80, true),
        p_notes: text(body.notes, 'Release notes', 8000),
        p_documentation: text(body.documentation, 'Documentation', 16000),
        p_previous: body.previousReleaseId ? workspaceId(body.previousReleaseId) : null,
        p_migration: text(body.migrationReport, 'Migration report', 8000),
        // SDK provenance is server-owned. Clients cannot certify a different SDK.
        p_sdk: 'genlayer-js@2.2.0'
      }
    }
  throw new RequestError(400, 'Choose a supported workspace action.')
}
