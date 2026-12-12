'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import AppPage from '@/components/layout/AppPage'
import SignInButton from '@/components/auth/SignInButton'
import { useAuth } from '@/components/providers/SiweAuthProvider'
import { Badge, Button, Field, Notice, Skeleton } from '@/components/ui/Foundation'

type Saved = {
  collection_id: string
  deployment_id: string
  watch: boolean
  address: string
  environment_id: string
  network: string
  source_matched: boolean
  source_hash: string | null
  compatibility: string
}
type Alert = {
  id: string
  environment_id: string
  tx_id: string
  phase: string
  successful: boolean
  created_at: string
  read_at: string | null
  address: string
  method: string | null
  network: string
}
type Records = {
  collections: { id: string; name: string }[]
  saved: Saved[]
  alerts: Alert[]
  suppressed: number
  coverage: string
}
async function request(body?: Record<string, unknown>, signal?: AbortSignal) {
  const response = await fetch(
    '/api/saved',
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal
        }
      : { cache: 'no-store', signal }
  )
  const result = await response.json()
  if (!response.ok)
    throw new Error(result.error || 'Saved applications are temporarily unavailable.')
  return result
}
export default function SavedApplications() {
  const { authenticated, sessionAddress } = useAuth()
  return (
    <AppPage
      eyebrow="APPLICATIONS / SAVED"
      title={
        <>
          Keep what <em>matters.</em>
        </>
      }
      description="Return to an exact recorded deployment, organize your applications, and follow confirmed transaction observations."
      actions={<SignInButton />}
    >
      {authenticated ? (
        <SavedRecords key={sessionAddress} />
      ) : (
        <Notice title="Keep your applications across devices">
          Sign in with your wallet to open your collections and private in-app alerts.
        </Notice>
      )}
    </AppPage>
  )
}
function SavedRecords() {
  const [data, setData] = useState<Records | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [name, setName] = useState('')
  const [collection, setCollection] = useState('')
  const [visible, setVisible] = useState(24)
  const [message, setMessage] = useState('')
  const generation = useRef(0)
  const refresh = useCallback(async (signal?: AbortSignal) => {
    const current = ++generation.current
    try {
      const result = await request(undefined, signal)
      if (current !== generation.current || signal?.aborted) return
      setData(result)
      setError(null)
    } catch (cause) {
      if (current === generation.current && !signal?.aborted)
        setError(cause instanceof Error ? cause.message : 'Saved records are unavailable.')
    } finally {
      if (current === generation.current && !signal?.aborted) setLoading(false)
    }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    void refresh(controller.signal)
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh(controller.signal)
    }, 30000)
    return () => {
      controller.abort()
      clearInterval(poll)
    }
  }, [refresh])
  async function change(body: Record<string, unknown>) {
    setPending(true)
    setError(null)
    setMessage('')
    try {
      const result = await request(body)
      if (body.action === 'collection') {
        setName('')
        setCollection(result.id)
      }
      await refresh()
      setMessage('Your saved records were updated.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'This update could not be saved.')
    } finally {
      setPending(false)
    }
  }
  const entries = useMemo(
    () => data?.saved.filter((item) => !collection || item.collection_id === collection) ?? [],
    [data, collection]
  )
  return (
    <div className="sy-stack">
      {error && (
        <Notice title="Saved records unavailable" error>
          {error}
          <Button variant="secondary" onClick={() => void refresh()}>
            Retry
          </Button>
        </Notice>
      )}
      {message && <p role="status">{message}</p>}
      {loading ? (
        <Skeleton label="Loading saved applications" />
      ) : (
        data && (
          <>
            <div className="sy-dashboard-grid">
              <section className="sy-panel sy-stack">
                <h2>Your collections</h2>
                <label className="sy-field">
                  Collection
                  <select
                    value={collection}
                    onChange={(event) => {
                      setCollection(event.target.value)
                      setVisible(24)
                    }}
                  >
                    <option value="">All collections</option>
                    {data.collections.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <form
                  className="sy-stack"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void change({ action: 'collection', name })
                  }}
                >
                  <Field
                    label="New collection name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    required
                    maxLength={80}
                  />
                  <Button type="submit" disabled={pending}>
                    Create collection
                  </Button>
                </form>
                <p className="sy-caption">
                  Up to twenty collections, with one hundred recorded deployments in each. Find an
                  application in Discover and choose Save application.
                </p>
                <Link className="sy-text-link" href="/registry">
                  Discover applications ↗
                </Link>
              </section>
              <section className="sy-panel sy-stack">
                <h2>Watch coverage</h2>
                <p>{data.coverage}</p>
                <p className="sy-caption">
                  Up to fifty watched entries per wallet. Delivery is limited to fifty new alerts
                  per hour and five hundred retained records. The inbox shows the latest one hundred
                  undismissed alerts.
                </p>
                <p className="sy-caption">
                  Unsubscribe with Stop watching. Existing alerts remain until dismissed or
                  retention cleanup. No email or webhook delivery is enabled by this feature.
                </p>
                {data.suppressed > 0 && (
                  <Notice title="Alert limit reached">
                    {data.suppressed} observations were suppressed by delivery limits. Use recorded
                    history to review transactions beyond the inbox coverage.
                  </Notice>
                )}
              </section>
            </div>
            <section className="sy-panel sy-stack">
              <h2>Saved deployments</h2>
              <p className="sy-caption">
                A bookmark preserves a deployment and its environment identity. It does not certify
                security, availability, or behavior after a network reset.
              </p>
              {entries.length ? (
                <ul className="sy-record-list sy-workspace-records">
                  {entries.slice(0, visible).map((item) => (
                    <li key={item.collection_id + item.deployment_id}>
                      <strong>
                        {data.collections.find((c) => c.id === item.collection_id)?.name ||
                          'Collection'}{' '}
                        · {item.network}
                      </strong>
                      <span className="sy-full-address">{item.address}</span>
                      <Badge state={item.source_matched ? 'success' : 'neutral'}>
                        {item.source_matched ? 'Exact source matched' : 'Source match not recorded'}
                      </Badge>
                      <p className="sy-caption break-all">Environment: {item.environment_id}</p>
                      <div className="sy-inline-actions">
                        <Link
                          className="sy-button sy-button-secondary"
                          href={`/interact/${item.address}?network=${encodeURIComponent(item.network)}&environmentId=${encodeURIComponent(item.environment_id)}&from=saved`}
                        >
                          Open application ↗
                        </Link>
                        <Button
                          variant="secondary"
                          disabled={pending}
                          onClick={() =>
                            void change({
                              action: 'save',
                              collectionId: item.collection_id,
                              deploymentId: item.deployment_id,
                              watch: !item.watch,
                              remove: false
                            })
                          }
                        >
                          {item.watch ? 'Stop watching' : 'Watch recorded outcomes'}
                        </Button>
                        <Button
                          variant="quiet"
                          disabled={pending}
                          onClick={() =>
                            void change({
                              action: 'save',
                              collectionId: item.collection_id,
                              deploymentId: item.deployment_id,
                              watch: false,
                              remove: true
                            })
                          }
                        >
                          Remove saved reference
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  No deployments are saved in this collection. Start with an application in
                  Discover.
                </p>
              )}
              {entries.length > visible && (
                <Button variant="secondary" onClick={() => setVisible((value) => value + 24)}>
                  Show more saved deployments
                </Button>
              )}
            </section>
            <section className="sy-panel sy-stack">
              <h2>In-app alerts</h2>
              <p className="sy-caption">
                The inbox refreshes while this page is visible. Recorded observations can lag behind
                the network. Alert eligibility starts when you begin watching and is limited to the
                exact saved environment.
              </p>
              {data.alerts.length ? (
                <ul className="sy-record-list sy-workspace-records">
                  {data.alerts.map((alert) => (
                    <li key={alert.id}>
                      <strong>
                        {alert.phase === 'finalized' && alert.successful
                          ? 'Execution succeeded and finalized'
                          : alert.phase === 'failed'
                            ? 'Execution failed'
                            : alert.phase === 'cancelled'
                              ? 'Transaction cancelled'
                              : 'Protocol finalized without confirmed success'}
                      </strong>
                      <span>
                        {alert.method || 'Contract action'} · {alert.network}
                      </span>
                      <span className="sy-full-address">{alert.tx_id}</span>
                      <time>{new Date(alert.created_at).toLocaleString()}</time>
                      <Badge>{alert.read_at ? 'Read' : 'Unread'}</Badge>
                      <div className="sy-inline-actions">
                        {!alert.read_at && (
                          <Button
                            variant="secondary"
                            disabled={pending}
                            onClick={() =>
                              void change({ action: 'alert', alertId: alert.id, dismiss: false })
                            }
                          >
                            Mark read
                          </Button>
                        )}
                        <Button
                          variant="quiet"
                          disabled={pending}
                          onClick={() =>
                            void change({ action: 'alert', alertId: alert.id, dismiss: true })
                          }
                        >
                          Dismiss alert
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  No in-app alerts are available. Start watching a saved deployment to receive new
                  recorded terminal observations.
                </p>
              )}
            </section>
          </>
        )
      )}
    </div>
  )
}
