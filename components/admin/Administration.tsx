'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import AppPage from '@/components/layout/AppPage'
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  Field,
  Notice,
  Skeleton,
  Table
} from '@/components/ui/Foundation'
import { getRegistryNetworks, NETWORKS, isNetworkId } from '@/lib/genlayer/networks'
import type { AdminAnalyticsEvent, DailyMetrics } from '@/lib/analytics/adminMetrics'

type Dataset = {
  configured: boolean
  series: DailyMetrics[]
  events: AdminAnalyticsEvent[]
  dataWarnings: string[]
}
type Metric =
  | 'deploys_total'
  | 'ai_generations'
  | 'active_wallets'
  | 'registry_views'
  | 'forks_total'
const metrics: Record<Metric, string> = {
  deploys_total: 'Reported deployment successes',
  ai_generations: 'Reported AI source loads',
  active_wallets: 'Address-days',
  registry_views: 'Reported discovery views',
  forks_total: 'Reported source copies'
}
const family = (event: string) =>
  /failed|error/.test(event)
    ? 'friction'
    : /deploy|contract|template|write/.test(event)
      ? 'build'
      : 'reach'
const amount = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

function Trend({ points }: { points: { date: string; value: number }[] }) {
  const maximum = Math.max(1, ...points.map((point) => point.value))
  const path = points
    .map(
      (point, index) =>
        `${index ? 'L' : 'M'}${20 + (index * 660) / Math.max(1, points.length - 1)},${180 - (point.value * 150) / maximum}`
    )
    .join(' ')
  return (
    <div className="sy-admin-trend">
      <svg
        viewBox="0 0 700 210"
        role="img"
        aria-label={`Daily observations across ${points.length} recorded dates; maximum ${maximum}`}
      >
        <path d="M20 180 H680" stroke="var(--sy-line)" fill="none" />
        <path d={path} stroke="var(--sy-text)" strokeWidth="2" fill="none" />
        {points.length > 0 && (
          <>
            <text x="20" y="204">
              {points[0].date}
            </text>
            <text x="680" y="204" textAnchor="end">
              {points[points.length - 1].date}
            </text>
          </>
        )}
      </svg>
      <p className="sy-caption">
        Dates with missing coverage are not proof of zero activity. Daily figures are available
        below.
      </p>
    </div>
  )
}

export default function Administration() {
  const [gate, setGate] = useState<'loading' | 'admin' | 'error'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [data, setData] = useState<Dataset | null>(null)
  const [loadedAt, setLoadedAt] = useState<number | null>(null)
  const [range, setRange] = useState('30')
  const [network, setNetwork] = useState('')
  const [metric, setMetric] = useState<Metric>('deploys_total')
  const [live, setLive] = useState(false)
  const [eventFamily, setEventFamily] = useState('')
  const [eventType, setEventType] = useState('')
  const [query, setQuery] = useState('')
  const [walletHash, setWalletHash] = useState<string | null>(null)
  const [detail, setDetail] = useState<AdminAnalyticsEvent | null>(null)
  const [maintenance, setMaintenance] = useState<string | null>(null)
  const [after, setAfter] = useState<string | null>(null)
  const load = useCallback(async (signal?: AbortSignal) => {
    setBusy(true)
    setError(null)
    try {
      const response = await fetch('/api/admin/analytics', { cache: 'no-store', signal })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error ?? 'Administration data is unavailable.')
      if (
        !Array.isArray(payload.series ?? []) ||
        !Array.isArray(payload.events ?? []) ||
        (payload.series?.length ?? 0) > 5100 ||
        (payload.events?.length ?? 0) > 50
      )
        throw new Error('The administration response exceeds the supported view.')
      if (!signal?.aborted) {
        setData({
          configured: payload.configured === true,
          series: payload.series ?? [],
          events: payload.events ?? [],
          dataWarnings: Array.isArray(payload.dataWarnings) ? payload.dataWarnings : []
        })
        setGate('admin')
        setLoadedAt(Date.now())
      }
    } catch (cause) {
      if (!signal?.aborted) {
        setError(cause instanceof Error ? cause.message : 'Administration data is unavailable.')
        setGate((previous) => (previous === 'admin' ? 'admin' : 'error'))
      }
    } finally {
      if (!signal?.aborted) setBusy(false)
    }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])
  useEffect(() => {
    if (!live || gate !== 'admin') return
    const controller = new AbortController()
    const timer = setInterval(() => void load(controller.signal), 30000)
    return () => {
      clearInterval(timer)
      controller.abort()
    }
  }, [live, gate, load])
  useEffect(() => {
    const controller = new AbortController()
    setWalletHash(null)
    if (!/^0x[0-9a-f]{40}$/i.test(query.trim()) || gate !== 'admin') return () => controller.abort()
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const response = await fetch(
            `/api/admin/analytics?wallet=${encodeURIComponent(query.trim())}`,
            { signal: controller.signal, cache: 'no-store' }
          )
          if (response.ok) {
            const result = await response.json()
            if (!controller.signal.aborted)
              setWalletHash(typeof result.walletHash === 'string' ? result.walletHash : null)
          }
        } catch {
          /* Direct event filtering remains available. */
        }
      })()
    }, 350)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, gate])
  const days = useMemo(() => {
    const cutoff =
      range === 'all' || loadedAt === null
        ? ''
        : new Date(loadedAt - (Number(range) - 1) * 86400000).toISOString().slice(0, 10)
    return (data?.series ?? [])
      .filter((day) => !cutoff || day.date >= cutoff)
      .sort((a, b) => a.date.localeCompare(b.date))
  }, [data, range, loadedAt])
  const dayValue = (day: DailyMetrics, key: Metric) =>
    network && key === 'deploys_total'
      ? amount(day.deploys_by_network?.[network])
      : network
        ? null
        : amount(day[key])
  const points = days.map((day) => ({ date: day.date, value: dayValue(day, metric) ?? 0 }))
  const eventCutoff = range === 'all' || loadedAt === null ? 0 : loadedAt - Number(range) * 86400000
  const candidates = (data?.events ?? []).filter(
    (event) =>
      (!network || event.network === network) && Date.parse(event.created_at) >= eventCutoff
  )
  const events = candidates.filter(
    (event) =>
      (!eventFamily || family(event.event_name) === eventFamily) &&
      (!eventType || event.event_name === eventType) &&
      (!query ||
        event.event_name.toLowerCase().includes(query.toLowerCase()) ||
        event.contract_address?.toLowerCase().includes(query.toLowerCase()) ||
        event.wallet_hash === walletHash)
  )
  const types = [...new Set((data?.events ?? []).map((event) => event.event_name))].sort()
  const byNetwork: Record<string, number> = {}
  const byTemplate: Record<string, number> = {}
  for (const day of days)
    for (const [name, count] of Object.entries(day.deploys_by_network ?? {}))
      byNetwork[name] = (byNetwork[name] ?? 0) + amount(count)
  for (const event of candidates)
    if (event.template_id) byTemplate[event.template_id] = (byTemplate[event.template_id] ?? 0) + 1
  const sum = (key: 'loaded' | 'started' | 'succeeded' | 'failed') =>
    !network && days.some((day) => day[key] !== null)
      ? days.reduce((total, day) => total + amount(day[key]), 0)
      : null
  async function maintain(
    action: 'queue-legacy' | 'reconcile' | 'index-addresses' | 'retry-index'
  ) {
    setBusy(true)
    setMaintenance(null)
    try {
      const response = await fetch('/api/admin/records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...(action === 'queue-legacy' && after ? { after } : {}) })
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Record maintenance could not complete.')
      if (action === 'queue-legacy') {
        setAfter(result.nextCursor ?? null)
        setMaintenance(
          `${result.scanned} legacy rows scanned; ${result.eligible} eligible references queued. No proof is inferred from legacy data.${result.nextCursor ? ' Another batch is available.' : ''}`
        )
      } else if (action === 'retry-index')
        setMaintenance(
          `${result.queued} blocked address jobs queued for another independent check. Retry limits and environment checks remain enforced.`
        )
      else if (action === 'index-addresses')
        setMaintenance(
          result.claimed
            ? `${result.processed} transaction references independently inspected.${result.reason ? ` Progress paused: ${result.reason}.` : ` ${result.remaining} remain in this address snapshot.`} Coverage is limited to known recorded addresses.`
            : 'No address indexing work is currently due.'
        )
      else
        setMaintenance(
          `${result.examined} pending references examined; ${result.confirmed} confirmed, ${result.rejected} rejected, ${result.pending} still pending, and ${result.errors} unavailable observations. Only finalized successful receipt evidence creates a confirmed record.`
        )
    } catch (cause) {
      setMaintenance(cause instanceof Error ? cause.message : 'Record maintenance is unavailable.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <AppPage
      eyebrow="OPERATIONS / ADMINISTRATION"
      title={
        <>
          Understand the <em>activity.</em>
        </>
      }
      description="Review service observations, coverage limits, and receipt-based record maintenance. This operations dashboard is public and requires no sign-in."
      actions={
        <div className="sy-inline-actions">
          <Button variant="secondary" onClick={() => void load()} disabled={busy}>
            Refresh
          </Button>
        </div>
      }
    >
      {error && (
        <Notice title="Administration unavailable" error>
          {error}
        </Notice>
      )}
      {gate === 'loading' ? (
        <Skeleton label="Loading operations data" />
      ) : gate === 'error' ? (
        <EmptyState title="Operations data is unavailable">
          Refresh to try again. No sign-in is required.
        </EmptyState>
      ) : (
        <>
          {!data?.configured && (
            <Notice title="Database not configured">
              Operational data cannot be loaded until the server database is configured.
            </Notice>
          )}
          <Notice title="Public operations dashboard">
            Anyone with this URL can view analytics and run the supported record-maintenance
            actions. Every confirmed record still requires independent receipt evidence.
          </Notice>
          <Notice title="Analytics are observations">
            Client events and earlier rollups do not prove successful execution, ownership,
            conversion, or unique people. Address-days sum per-day address counts and can count the
            same address on multiple dates.
          </Notice>
          {data?.dataWarnings.map((warning) => (
            <Notice title="Coverage limitation" key={warning}>
              {warning}
            </Notice>
          ))}
          <div className="sy-filter-bar">
            <div className="sy-field">
              <label htmlFor="admin-range">Date range</label>
              <select
                id="admin-range"
                value={range}
                onChange={(event) => setRange(event.target.value)}
              >
                <option value="7">Last 7 UTC days</option>
                <option value="30">Last 30 UTC days</option>
                <option value="60">Last 60 UTC days</option>
                <option value="all">All available stored dates</option>
              </select>
            </div>
            <div className="sy-field">
              <label htmlFor="admin-network">Environment</label>
              <select
                id="admin-network"
                value={network}
                onChange={(event) => setNetwork(event.target.value)}
              >
                <option value="">All environments</option>
                {getRegistryNetworks().map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
            <label className="sy-check">
              <input
                type="checkbox"
                checked={live}
                onChange={(event) => setLive(event.target.checked)}
              />
              Refresh every 30 seconds
            </label>
            <p className="sy-caption">
              {loadedAt ? `Loaded ${new Date(loadedAt).toLocaleTimeString()}` : 'No data loaded'}
            </p>
          </div>
          <div className="sy-admin-metrics">
            {(Object.entries(metrics) as [Metric, string][]).map(([key, label]) => (
              <button
                type="button"
                className="sy-panel"
                key={key}
                aria-pressed={metric === key}
                onClick={() => setMetric(key)}
              >
                <span>{label}</span>
                <strong>
                  {!data?.configured || !days.length || (network && key !== 'deploys_total')
                    ? 'Unavailable'
                    : days
                        .reduce((total, day) => total + (dayValue(day, key) ?? 0), 0)
                        .toLocaleString()}
                </strong>
                <span className="sy-caption">
                  {network && key !== 'deploys_total'
                    ? 'No environment-specific breakdown'
                    : 'Sum across available recorded dates'}
                </span>
              </button>
            ))}
          </div>
          <section className="sy-panel sy-stack">
            <h2>{metrics[metric]}</h2>
            {network && metric !== 'deploys_total' ? (
              <EmptyState title="This breakdown is unavailable">
                Only reported deployments have an environment-specific daily breakdown.
              </EmptyState>
            ) : points.length ? (
              <>
                <Trend points={points} />
                <details>
                  <summary>Inspect daily observations</summary>
                  <Table
                    caption="Recorded daily values"
                    headings={['UTC date', 'Value', 'Source']}
                    rows={days.map((day) => [
                      day.date,
                      dayValue(day, metric)?.toLocaleString() ?? 'Unavailable',
                      day.data_source
                    ])}
                  />
                </details>
              </>
            ) : (
              <EmptyState title="No observations in this range">
                Choose another date range or refresh after activity is recorded.
              </EmptyState>
            )}
          </section>
          <div className="sy-dashboard-grid" style={{ marginTop: 28 }}>
            <section className="sy-panel">
              <h2>Reported deployments by environment</h2>
              <Table
                caption="Available daily network breakdown"
                headings={['Environment', 'Reported events']}
                rows={Object.entries(byNetwork)
                  .filter(([name]) => !network || name === network)
                  .map(([name, count]) => [
                    isNetworkId(name) ? NETWORKS[name].name : name,
                    count.toLocaleString()
                  ])}
              />
            </section>
            <section className="sy-panel">
              <h2>Recent example observations</h2>
              <p className="sy-caption">
                Counts from the latest 50 events, rather than all-time totals.
              </p>
              <Table
                caption="Examples in the recent event sample"
                headings={['Example ID', 'Events']}
                rows={Object.entries(byTemplate).map(([name, count]) => [
                  name,
                  count.toLocaleString()
                ])}
              />
            </section>
          </div>
          <section className="sy-panel sy-stack" style={{ marginTop: 28 }}>
            <h2>Reported workflow stages</h2>
            <p className="sy-caption">
              Stage counts are independent observations. They do not establish a user funnel or a
              conversion rate.
            </p>
            <Table
              caption="Recorded stages in the selected available dates"
              headings={['Stage', 'Reported events']}
              rows={(['loaded', 'started', 'succeeded', 'failed'] as const).map((key) => [
                key,
                sum(key)?.toLocaleString() ?? 'Not recorded'
              ])}
            />
          </section>
          <section className="sy-panel sy-stack" style={{ marginTop: 28 }}>
            <div className="sy-section-heading">
              <h2>Recent event sample</h2>
              <Badge>Up to 50 events</Badge>
            </div>
            <div className="sy-filter-bar">
              <Field
                label="Find an event, wallet, or earlier contract reference"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                maxLength={100}
              />
              <div className="sy-field">
                <label htmlFor="admin-family">Event family</label>
                <select
                  id="admin-family"
                  value={eventFamily}
                  onChange={(event) => setEventFamily(event.target.value)}
                >
                  <option value="">All families</option>
                  <option value="reach">Reach</option>
                  <option value="build">Build</option>
                  <option value="friction">Friction</option>
                </select>
              </div>
              <div className="sy-field">
                <label htmlFor="admin-event-type">Event type</label>
                <select
                  id="admin-event-type"
                  value={eventType}
                  onChange={(event) => setEventType(event.target.value)}
                >
                  <option value="">All types</option>
                  {types.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <Table
              caption="Filtered recent event sample; this is not confirmed transaction history"
              headings={['Time', 'Event', 'Environment', 'Details']}
              rows={events.map((event) => [
                new Date(event.created_at).toLocaleString(),
                event.event_name,
                event.network ?? 'Not recorded',
                <Button key="details" variant="quiet" onClick={() => setDetail(event)}>
                  Inspect event
                </Button>
              ])}
            />
          </section>
          <section className="sy-panel sy-stack" style={{ marginTop: 28 }}>
            <h2>Evidence record maintenance</h2>
            <p className="sy-caption">
              A legacy scan queues up to 200 references. Reconciliation checks up to two pending
              submissions against current RPC evidence. Existing legacy records are retained, and
              queueing does not publish them as confirmed.
            </p>
            <div className="sy-inline-actions">
              <Button variant="secondary" disabled={busy} onClick={() => maintain('queue-legacy')}>
                {after ? 'Queue next legacy batch' : 'Queue a legacy reference batch'}
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => maintain('reconcile')}>
                Reconcile two pending submissions
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => maintain('index-addresses')}
              >
                Inspect one address batch
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => maintain('retry-index')}>
                Retry eligible blocked index jobs
              </Button>
            </div>
            {maintenance && <Notice title="Maintenance observation">{maintenance}</Notice>}
          </section>
        </>
      )}
      <Dialog open={detail !== null} onClose={() => setDetail(null)} title="Recorded event details">
        {detail && (
          <div className="sy-stack">
            <p>This is an analytics observation, not execution evidence.</p>
            <pre className="sy-source-preview">
              {JSON.stringify(detail, null, 2).slice(0, 12000)}
            </pre>
          </div>
        )}
      </Dialog>
    </AppPage>
  )
}
