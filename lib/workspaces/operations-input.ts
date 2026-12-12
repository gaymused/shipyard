import { isAddress } from 'viem'
import { RequestError } from '@/lib/server/http'
import { workspaceId } from './input'

export const INCIDENT_STATUSES = ['investigating', 'identified', 'monitoring', 'resolved'] as const
export const INCIDENT_SEVERITIES = ['low', 'medium', 'high', 'critical'] as const
function text(value: unknown, max: number) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > max ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)
  )
    throw new RequestError(400, `Provide nonempty incident text up to ${max} characters.`)
  return value.trim()
}
export function incidentCommand(body: Record<string, unknown>, actor: string) {
  if (
    Object.keys(body).some(
      (key) =>
        ![
          'action',
          'workspaceId',
          'applicationId',
          'releaseId',
          'title',
          'description',
          'severity',
          'assignee',
          'transactionId',
          'incidentId',
          'revision',
          'status',
          'message'
        ].includes(key)
    )
  )
    throw new RequestError(400, 'Use the supported incident fields.')
  const p_workspace = workspaceId(body.workspaceId)
  if (
    !INCIDENT_SEVERITIES.includes(body.severity as (typeof INCIDENT_SEVERITIES)[number]) ||
    typeof body.assignee !== 'string' ||
    !isAddress(body.assignee)
  )
    throw new RequestError(400, 'Choose a severity and a current publisher assignee.')
  const common = {
    p_workspace,
    p_actor: actor,
    p_severity: body.severity,
    p_assignee: body.assignee.toLowerCase()
  }
  if (body.action === 'create') {
    if (
      body.transactionId &&
      (typeof body.transactionId !== 'string' || !/^0x[0-9a-f]{64}$/i.test(body.transactionId))
    )
      throw new RequestError(400, 'Provide a recorded transaction ID.')
    return {
      fn: 'create_workspace_incident',
      args: {
        ...common,
        p_application: body.applicationId ? workspaceId(body.applicationId) : null,
        p_release: body.releaseId ? workspaceId(body.releaseId) : null,
        p_title: text(body.title, 140),
        p_description: text(body.description, 4000),
        p_transaction:
          typeof body.transactionId === 'string' && body.transactionId
            ? body.transactionId.toLowerCase()
            : null
      }
    }
  }
  if (body.action === 'update') {
    if (
      !Number.isSafeInteger(body.revision) ||
      Number(body.revision) < 1 ||
      Number(body.revision) > 10000 ||
      !INCIDENT_STATUSES.includes(body.status as (typeof INCIDENT_STATUSES)[number])
    )
      throw new RequestError(400, 'Choose a supported incident status and current revision.')
    return {
      fn: 'update_workspace_incident',
      args: {
        ...common,
        p_incident: workspaceId(body.incidentId),
        p_expected: body.revision,
        p_status: body.status,
        p_message: text(body.message, 4000)
      }
    }
  }
  throw new RequestError(400, 'Choose a supported incident action.')
}
