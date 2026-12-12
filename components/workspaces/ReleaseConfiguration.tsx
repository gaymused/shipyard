'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { parsePresentation, type PresentationRecord } from '@/lib/applications/presentation'
import { Notice } from '@/components/ui/Foundation'

export default function ReleaseConfiguration({
  workspaceId,
  deploymentId,
  onReady
}: {
  workspaceId: string
  deploymentId: string
  onReady: (ready: boolean) => void
}) {
  const [record, setRecord] = useState<PresentationRecord | null>(null)
  const [target, setTarget] = useState<{
    address: string
    network: string
    environmentId: string
  } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    setRecord(null)
    onReady(false)
    setTarget(null)
    setError('')
    setLoading(Boolean(deploymentId))
    if (!deploymentId) return () => controller.abort()
    void (async () => {
      try {
        const response = await fetch(
          `/api/workspaces/releases?workspaceId=${encodeURIComponent(workspaceId)}&deploymentId=${encodeURIComponent(deploymentId)}`,
          { signal: controller.signal, cache: 'no-store' }
        )
        const data = await response.json()
        if (!response.ok)
          throw new Error(data.error || 'The release configuration could not be loaded.')
        if (data.presentation)
          data.presentation.presentation = parsePresentation(data.presentation.presentation)
        if (!controller.signal.aborted) {
          setRecord(data.presentation)
          setTarget(data.deployment)
          onReady(Boolean(data.presentation))
        }
      } catch (cause) {
        if (!controller.signal.aborted)
          setError(
            cause instanceof Error ? cause.message : 'The release configuration is unavailable.'
          )
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    })()
    return () => controller.abort()
  }, [workspaceId, deploymentId, onReady])
  return (
    <div className="sy-stack" aria-label="Release action configuration">
      <h3>Review application actions</h3>
      {loading && <p role="status">Loading the saved configuration…</p>}
      {error && (
        <Notice title="Configuration unavailable" error>
          {error}
        </Notice>
      )}
      {!record ? (
        <>
          {!loading && (
            <p>
              Choose a deployment with saved application information. Its recorded deployer can
              configure action labels, explanations, and input examples from the application page.
            </p>
          )}
          {target && (
            <Link
              className="sy-text-link"
              href={`/interact/${target.address}?network=${encodeURIComponent(target.network)}&environmentId=${encodeURIComponent(target.environmentId)}&from=workspaces`}
            >
              Configure application information ↗
            </Link>
          )}
        </>
      ) : (
        <>
          <input type="hidden" name="presentationRevision" value={record.revision} />
          <strong>{record.presentation.name}</strong>
          <p>{record.presentation.purpose}</p>
          <p className="sy-caption">
            Configuration revision {record.revision}. Publisher reports:{' '}
            {record.presentation.maintenance}. These descriptions and examples are publisher claims.
          </p>
          {record.presentation.maintenanceNote && <p>{record.presentation.maintenanceNote}</p>}
          {!record.presentation.actions.length && (
            <p>
              This configuration has no application actions. Advanced public methods remain
              separate.
            </p>
          )}
          <ul className="sy-record-list sy-workspace-records">
            {record.presentation.actions.map((action) => (
              <li key={action.method}>
                <strong>{action.label}</strong>
                <p>{action.description}</p>
                <span className="sy-caption">
                  {action.method} · {action.readonly ? 'Read' : 'Wallet approval required'}
                </span>
                {action.inputs.map((input) => (
                  <p className="sy-break" key={input.name}>
                    {input.label}: {input.help}
                    {input.example !== undefined && (
                      <>
                        {' '}
                        Example: <code>{input.example}</code>
                      </>
                    )}
                  </p>
                ))}
              </li>
            ))}
          </ul>
          <label className="sy-checkbox">
            <input name="configurationReviewed" type="checkbox" required /> I reviewed this
            configuration. Preserve its actions and examples in this release.
          </label>
        </>
      )}
    </div>
  )
}
