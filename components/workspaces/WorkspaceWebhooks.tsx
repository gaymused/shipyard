'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button, Field, Notice } from '@/components/ui/Foundation'
import CopyButton from '@/components/ui/CopyButton'

const eventChoices = [
  ['release.published', 'Release published'],
  ['transaction.finalized', 'Execution finalized'],
  ['transaction.failed', 'Execution failed'],
  ['transaction.cancelled', 'Transaction cancelled']
] as const
type Snapshot = {
  enabled: boolean
  receiverOrigins: string[]
  coverage: string
  suppressed: number
  subscriptions: {
    id: string
    label: string
    endpoint: string
    topics: string[]
    paused: boolean
  }[]
  deliveries: {
    id: string
    webhook_id: string
    topic: string
    state: string
    attempts: number
    last_status: number | null
    last_error: string | null
    next_attempt_at: string
    created_at: string
  }[]
}
async function request(workspaceId: string, body?: Record<string, unknown>) {
  const response = await fetch(
    `/api/workspaces/webhooks?workspaceId=${encodeURIComponent(workspaceId)}`,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...body, workspaceId })
        }
      : { cache: 'no-store' }
  )
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || 'Workspace notifications are unavailable.')
  return result
}

export default function WorkspaceWebhooks({
  workspaceId,
  canEdit
}: {
  workspaceId: string
  canEdit: boolean
}) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [secret, setSecret] = useState<string | null>(null)
  const reload = useCallback(async () => {
    const data = await request(workspaceId)
    setSnapshot(data)
    setError(null)
  }, [workspaceId])
  useEffect(() => {
    let active = true
    const refresh = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const data = await request(workspaceId)
        if (active) {
          setSnapshot(data)
          setError(null)
        }
      } catch (cause) {
        if (active)
          setError(cause instanceof Error ? cause.message : 'Notifications are unavailable.')
      }
    }
    void refresh()
    const timer = setInterval(() => void refresh(), 30000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [workspaceId])
  async function mutate(body: Record<string, unknown>) {
    setPending(true)
    setError(null)
    try {
      const result = await request(workspaceId, body)
      if (result.signingSecret) setSecret(result.signingSecret)
      await reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The notification update failed.')
    } finally {
      setPending(false)
    }
  }
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget,
      values = new FormData(form)
    await mutate({
      action: 'create',
      label: values.get('label'),
      endpoint: values.get('endpoint'),
      topics: values.getAll('topics')
    })
  }
  return (
    <section className="sy-panel sy-stack" aria-labelledby="workspace-notifications-title">
      <h2 id="workspace-notifications-title">Delivery notifications</h2>
      <p>
        Send signed release and terminal transaction events to a registered receiver. Events cover
        deployments in this workspace’s published releases.
      </p>
      {error && (
        <Notice title="Notifications unavailable" error>
          {error}
          <Button variant="secondary" onClick={() => void reload().catch(() => {})}>
            Refresh notifications
          </Button>
        </Notice>
      )}
      {snapshot && !snapshot.enabled && (
        <Notice title="Delivery is not configured">
          Existing subscription history remains available. New receivers and delivery retries will
          be available after the service is configured.
        </Notice>
      )}
      {secret && (
        <Notice title="Save your signing secret">
          <p>
            This secret is shown once. Store it securely at your receiver before processing events.
            Shipyard does not keep a retrievable plaintext copy.
          </p>
          <Field label="Webhook signing secret" readOnly value={secret} autoComplete="off" />
          <CopyButton value={secret} label="signing secret" />
          <Button variant="quiet" onClick={() => setSecret(null)}>
            I have saved the secret
          </Button>
        </Notice>
      )}
      {canEdit && snapshot?.enabled && (
        <form className="sy-stack" onSubmit={(event) => void create(event)}>
          <Field label="Receiver name" name="label" maxLength={80} required />
          <Field
            label="HTTPS receiver URL"
            name="endpoint"
            type="url"
            maxLength={2048}
            required
            hint="Use a registered origin. Credentials, query parameters, and fragments are not accepted."
          />
          <p className="sy-caption break-all">
            Registered origins: {snapshot.receiverOrigins.join(', ')}
          </p>
          <fieldset className="sy-stack">
            <legend>Events to deliver</legend>
            {eventChoices.map(([value, label]) => (
              <label key={value} className="flex items-center gap-3">
                <input type="checkbox" name="topics" value={value} defaultChecked />
                {label}
              </label>
            ))}
          </fieldset>
          <p className="sy-caption">
            The receiver will get the workspace ID and selected public release or transaction facts.
            Its URL and delivery history are visible to workspace members.
          </p>
          <Button type="submit" disabled={pending || snapshot.subscriptions.length >= 5}>
            Add receiver
          </Button>
        </form>
      )}
      {snapshot?.subscriptions.length ? (
        <ul className="sy-record-list sy-workspace-records">
          {snapshot.subscriptions.map((hook) => (
            <li key={hook.id}>
              <strong>{hook.label}</strong>
              <span className="break-all">{hook.endpoint}</span>
              <span>
                {hook.paused ? 'Paused' : 'Active'} · {hook.topics.join(', ')}
              </span>
              {canEdit && (
                <>
                  <Button
                    variant="secondary"
                    disabled={pending || (!hook.paused ? false : !snapshot.enabled)}
                    onClick={() =>
                      void mutate({ action: hook.paused ? 'resume' : 'pause', id: hook.id })
                    }
                  >
                    {hook.paused ? 'Resume delivery' : 'Pause delivery'}
                  </Button>
                  <details>
                    <summary>Remove receiver</summary>
                    <p>
                      Removal stops new delivery, cancels queued attempts, and clears the stored
                      signing secret. A request already in flight cannot be recalled.
                    </p>
                    <Button
                      variant="secondary"
                      disabled={pending}
                      onClick={() => void mutate({ action: 'remove', id: hook.id })}
                    >
                      Confirm removal
                    </Button>
                  </details>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        snapshot && <p>No receivers are registered for this workspace.</p>
      )}
      {snapshot && (
        <>
          <h3>Recent deliveries</h3>
          {snapshot.deliveries.length ? (
            <ul className="sy-record-list sy-workspace-records">
              {snapshot.deliveries.map((delivery) => (
                <li key={delivery.id}>
                  <strong>{delivery.topic}</strong>
                  <span>
                    {delivery.state} · {delivery.attempts} of 8 attempts
                  </span>
                  <span className="break-all sy-caption">{delivery.id}</span>
                  <span className="sy-caption">
                    {delivery.last_status
                      ? `HTTP ${delivery.last_status}`
                      : 'No HTTP acknowledgement'}
                    {delivery.last_error ? ` · ${delivery.last_error}` : ''}
                  </span>
                  {canEdit &&
                    snapshot.enabled &&
                    delivery.state === 'dead' &&
                    delivery.attempts < 8 && (
                      <Button
                        variant="secondary"
                        disabled={pending}
                        onClick={() => void mutate({ action: 'retry', id: delivery.id })}
                      >
                        Retry delivery
                      </Button>
                    )}
                </li>
              ))}
            </ul>
          ) : (
            <p>No matching events have been queued since receiver registration.</p>
          )}
          <p className="sy-caption">{snapshot.coverage}</p>
          <p className="sy-caption">
            Suppressed events: {snapshot.suppressed}. Receivers must deduplicate by delivery ID. A
            timeout can occur after a receiver has processed an event.
          </p>
        </>
      )}
    </section>
  )
}
