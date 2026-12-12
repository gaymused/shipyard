'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button, Field, Notice } from '@/components/ui/Foundation'
import { INCIDENT_SEVERITIES, INCIDENT_STATUSES } from '@/lib/workspaces/operations-input'
import WorkspaceHistory from './WorkspaceHistory'

type Incident = {
  id: string
  title: string
  description: string
  status: string
  severity: string
  assigned_wallet: string
  revision: number
  evidence: Record<string, unknown>
  updated_at: string
}
export default function WorkspaceIncidents({
  workspaceId,
  canEdit,
  publishers,
  applications,
  releases,
  transactions
}: {
  workspaceId: string
  canEdit: boolean
  publishers: string[]
  applications: { id: string; name: string }[]
  releases: { id: string; label: string; application_id: string }[]
  transactions: { tx_id: string; phase: string; environment_id: string }[]
}) {
  const [incidents, setIncidents] = useState<Incident[]>([]),
    [coverage, setCoverage] = useState(''),
    [error, setError] = useState<string | null>(null),
    [pending, setPending] = useState(false),
    [history, setHistory] = useState('')
  const reload = useCallback(
    async (signal?: AbortSignal) => {
      const response = await fetch(
        '/api/workspaces/incidents?workspaceId=' + encodeURIComponent(workspaceId),
        { cache: 'no-store', signal }
      )
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Incident records are unavailable.')
      if (!signal?.aborted) {
        setIncidents(data.incidents)
        setCoverage(data.coverage)
        setError(null)
      }
    },
    [workspaceId]
  )
  useEffect(() => {
    const request = new AbortController()
    void reload(request.signal).catch((cause) => {
      if (!request.signal.aborted)
        setError(cause instanceof Error ? cause.message : 'Incidents are unavailable.')
    })
    return () => request.abort()
  }, [reload])
  async function mutate(
    event: FormEvent<HTMLFormElement>,
    action: 'create' | 'update',
    incident?: Incident
  ) {
    event.preventDefault()
    setPending(true)
    setError(null)
    const form = event.currentTarget,
      values = Object.fromEntries(new FormData(form))
    try {
      const response = await fetch('/api/workspaces/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...values,
          action,
          workspaceId,
          ...(incident ? { incidentId: incident.id, revision: incident.revision } : {})
        })
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'The incident update was not saved.')
      if (action === 'create') form.reset()
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The incident update was not saved.')
    } finally {
      setPending(false)
    }
  }
  const assignees = (current?: string) => [
    ...new Set([...(current ? [current] : []), ...publishers])
  ]
  return (
    <>
      <section className="sy-panel sy-stack" aria-labelledby="workspace-incidents-title">
        <h2 id="workspace-incidents-title">Incidents</h2>
        <p>
          Assign and track operational reports. A linked transaction preserves its recorded outcome;
          publisher status updates do not change protocol evidence.
        </p>
        {error && (
          <Notice title="Incident records unavailable" error>
            {error}
            <Button
              variant="secondary"
              onClick={() =>
                void reload().catch((cause) =>
                  setError(cause instanceof Error ? cause.message : 'Refresh failed.')
                )
              }
            >
              Refresh incidents
            </Button>
          </Notice>
        )}
        {canEdit && (
          <details>
            <summary>Report an incident</summary>
            <form className="sy-stack" onSubmit={(event) => void mutate(event, 'create')}>
              <Field label="Incident title" name="title" maxLength={140} required />
              <label className="sy-field">
                Description
                <textarea name="description" maxLength={4000} rows={4} required />
              </label>
              <label className="sy-field">
                Severity
                <select name="severity" defaultValue="medium">
                  {INCIDENT_SEVERITIES.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
              <label className="sy-field">
                Assigned publisher
                <select name="assignee" required>
                  {publishers.map((wallet) => (
                    <option key={wallet} value={wallet}>
                      {wallet}
                    </option>
                  ))}
                </select>
              </label>
              <label className="sy-field">
                Application
                <select name="applicationId">
                  <option value="">Workspace-wide incident</option>
                  {applications.map((app) => (
                    <option key={app.id} value={app.id}>
                      {app.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="sy-field">
                Released deployment
                <select name="releaseId">
                  <option value="">No release linked</option>
                  {releases.map((release) => (
                    <option key={release.id} value={release.id}>
                      {release.label} · {release.id}
                    </option>
                  ))}
                </select>
              </label>
              <Field
                label="Recorded transaction ID"
                name="transactionId"
                placeholder="Optional 0x transaction ID"
                maxLength={66}
                list="workspace-incident-transactions"
                hint="A linked transaction must match the selected release’s exact environment and address."
              />
              <datalist id="workspace-incident-transactions">
                {transactions.map((tx) => (
                  <option key={`${tx.environment_id}:${tx.tx_id}`} value={tx.tx_id}>
                    {tx.phase} · {tx.environment_id}
                  </option>
                ))}
              </datalist>
              <Button type="submit" disabled={pending}>
                Create incident
              </Button>
            </form>
          </details>
        )}
        {incidents.length ? (
          <ul className="sy-record-list sy-workspace-records">
            {incidents.map((incident) => (
              <li key={incident.id}>
                <strong>{incident.title}</strong>
                <span>
                  {incident.status} · {incident.severity} · revision {incident.revision}
                </span>
                <p className="whitespace-pre-wrap">{incident.description}</p>
                <span className="break-all sy-caption">Assigned to {incident.assigned_wallet}</span>
                <span className="break-all sy-caption">Incident {incident.id}</span>
                <time>{new Date(incident.updated_at).toLocaleString()}</time>
                <details>
                  <summary>Linked recorded evidence</summary>
                  <pre className="sy-code-input whitespace-pre-wrap break-all">
                    {JSON.stringify(incident.evidence, null, 2)}
                  </pre>
                </details>
                <Button variant="secondary" onClick={() => setHistory(incident.id)}>
                  Open incident history
                </Button>
                {canEdit && (
                  <details>
                    <summary>Update incident</summary>
                    <form
                      className="sy-stack"
                      key={incident.revision}
                      onSubmit={(event) => void mutate(event, 'update', incident)}
                    >
                      <label className="sy-field">
                        Status
                        <select name="status" defaultValue={incident.status}>
                          {INCIDENT_STATUSES.map((value) => (
                            <option key={value} value={value}>
                              {value}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="sy-field">
                        Severity
                        <select name="severity" defaultValue={incident.severity}>
                          {INCIDENT_SEVERITIES.map((value) => (
                            <option key={value} value={value}>
                              {value}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="sy-field">
                        Assigned publisher
                        <select name="assignee" defaultValue={incident.assigned_wallet}>
                          {assignees(incident.assigned_wallet).map((wallet) => (
                            <option
                              key={wallet}
                              value={wallet}
                              disabled={!publishers.includes(wallet)}
                            >
                              {wallet}
                              {!publishers.includes(wallet) ? ' · no longer a publisher' : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="sy-field">
                        Update message
                        <textarea name="message" maxLength={4000} rows={3} required />
                      </label>
                      <p className="sy-caption">
                        Reopen a resolved report with investigating status. Resolving a report does
                        not reverse a blockchain transaction.
                      </p>
                      <Button type="submit" disabled={pending}>
                        Save incident update
                      </Button>
                    </form>
                  </details>
                )}
              </li>
            ))}
          </ul>
        ) : (
          !error && <p>No incident reports are recorded.</p>
        )}
        <p className="sy-caption">{coverage}</p>
        <form
          className="sy-stack"
          onSubmit={(event) => {
            event.preventDefault()
            const value = new FormData(event.currentTarget).get('incidentId')
            if (typeof value === 'string') setHistory(value)
          }}
        >
          <Field
            label="Open older incident history by ID"
            name="incidentId"
            required
            pattern="[0-9a-fA-F-]{36}"
            maxLength={36}
            hint="Incident IDs are preserved in workspace history and exports."
          />
          <Button type="submit" variant="secondary">
            Open recorded incident history
          </Button>
        </form>
      </section>
      {history && (
        <WorkspaceHistory
          key={`${workspaceId}:${history}`}
          workspaceId={workspaceId}
          section="incident"
          incidentId={history}
        />
      )}
    </>
  )
}
