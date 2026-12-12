'use client'

import { useEffect, useState } from 'react'
import { Button, Notice } from '@/components/ui/Foundation'
type Summary = {
  observations: number
  phases: Record<string, number>
  settlement: {
    covered: number
    missing: number
    consumed: string | null
    refunded: string | null
    deposited: string | null
    scope: string
    unit: string
  }
  scope: string
}
export default function WorkspaceOperations({ workspaceId }: { workspaceId: string }) {
  const [value, setValue] = useState<Summary | null>(null),
    [error, setError] = useState<string | null>(null),
    [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setBusy(true)
    void fetch('/api/workspaces/operations?workspaceId=' + encodeURIComponent(workspaceId), {
      cache: 'no-store',
      signal: controller.signal
    })
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Operations are unavailable.')
        if (!controller.signal.aborted) {
          setValue(data)
          setError(null)
        }
      })
      .catch((cause) => {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : 'Operations are unavailable.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false)
      })
    return () => controller.abort()
  }, [workspaceId, revision])
  return (
    <section className="sy-panel sy-stack" aria-labelledby="workspace-operations-title">
      <h2 id="workspace-operations-title">Recorded operational overview</h2>
      <p>
        Inspect queues, outcomes, and available fee settlement for the workspace’s recorded
        deployments.
      </p>
      <Button variant="secondary" disabled={busy} onClick={() => setRevision((value) => value + 1)}>
        Refresh recorded overview
      </Button>
      {busy && <p role="status">Loading recorded operations…</p>}
      {error && (
        <Notice title="Operations unavailable" error>
          {error}
        </Notice>
      )}
      {value && (
        <>
          <dl className="sy-stack">
            <div>
              <dt>Recorded observations</dt>
              <dd>{value.observations}</dd>
            </div>
            {Object.entries(value.phases).map(([phase, count]) => (
              <div key={phase}>
                <dt>{phase}</dt>
                <dd>{count}</dd>
              </div>
            ))}
          </dl>
          <h3>Recorded fee settlement</h3>
          <p>
            {value.settlement.covered} observations have qualified settlement;{' '}
            {value.settlement.missing} are unavailable.
          </p>
          <dl className="sy-stack">
            {(['deposited', 'consumed', 'refunded'] as const).map((name) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd className="break-all">{value.settlement[name] ?? 'Unavailable'}</dd>
              </div>
            ))}
          </dl>
          <p className="sy-caption">
            {value.settlement.unit}. {value.settlement.scope}
          </p>
          <p className="sy-caption">{value.scope}</p>
        </>
      )}
    </section>
  )
}
