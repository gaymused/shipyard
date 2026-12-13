'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import AppPage from '@/components/layout/AppPage'
import { Badge, Button, EmptyState, Field, Notice, Skeleton } from '@/components/ui/Foundation'
import { DEFAULT_NETWORK, getRegistryNetworks, NETWORKS } from '@/lib/genlayer/networks'
import type { NetworkId } from '@/types'
import type { ContractEntry } from '@/lib/records/catalog-route'
import ConfirmedActivity from '@/components/activity/ConfirmedActivity'
import { SaveDeployment } from '@/components/applications/SaveDeployment'
import IndexCoverage from './IndexCoverage'

export default function Discovery() {
  const [network, setNetwork] = useState<NetworkId>(DEFAULT_NETWORK)
  const [search, setSearch] = useState(''),
    [query, setQuery] = useState('')
  const [matched, setMatched] = useState(false)
  const [sort, setSort] = useState('newest')
  const [category, setCategory] = useState('')
  const [categoryDraft, setCategoryDraft] = useState('')
  const [maintenance, setMaintenance] = useState('')
  const [entries, setEntries] = useState<ContractEntry[]>([])
  const [next, setNext] = useState<string | null>(null),
    [total, setTotal] = useState<number | null>(null)
  const [busy, setBusy] = useState(true),
    [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const controller = useRef<AbortController | null>(null),
    generation = useRef(0)
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim().toLowerCase())
      setCategory(categoryDraft.trim().toLowerCase())
    }, 350)
    return () => clearTimeout(timer)
  }, [search, categoryDraft])
  const load = useCallback(
    async (cursor: string | null = null) => {
      controller.current?.abort()
      const current = ++generation.current
      const request = new AbortController()
      controller.current = request
      setBusy(true)
      setError(null)
      if (!cursor) {
        setEntries([])
        setNext(null)
        setTotal(null)
      }
      try {
        const params = new URLSearchParams({
          network,
          q: query,
          matched: String(matched),
          limit: '24',
          sort,
          category,
          maintenance
        })
        if (cursor) params.set('cursor', cursor)
        const response = await fetch(`/api/registry?${params}`, { signal: request.signal })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error ?? 'Recorded deployments could not be loaded.')
        if (!Array.isArray(data))
          throw new Error('The registry response is unavailable. Retry later.')
        if (request.signal.aborted || current !== generation.current) return
        setEntries((previous) =>
          cursor
            ? [
                ...previous,
                ...data.filter(
                  (item: ContractEntry) => !previous.some((existing) => existing.id === item.id)
                )
              ]
            : data
        )
        setNext(response.headers.get('X-Next-Cursor') || null)
        const countHeader = response.headers.get('X-Total-Count')
        const count = countHeader?.trim() ? Number(countHeader) : NaN
        setTotal(Number.isSafeInteger(count) && count >= 0 ? count : null)
      } catch (cause) {
        if (!request.signal.aborted && current === generation.current)
          setError(
            cause instanceof Error ? cause.message : 'Recorded deployments could not be loaded.'
          )
      } finally {
        if (current === generation.current) setBusy(false)
      }
    },
    [network, query, matched, sort, category, maintenance]
  )
  useEffect(() => {
    void load()
    const request = controller.current
    return () => request?.abort()
  }, [load])
  async function copy(address: string) {
    try {
      await navigator.clipboard.writeText(address)
      setCopied(address)
    } catch {
      setError(
        'The address could not be copied. Select the displayed address and copy it manually.'
      )
    }
  }
  const environment = NETWORKS[network]
  return (
    <AppPage
      eyebrow="EXPLORE / DISCOVER"
      title={
        <>
          Find a starting point.
          <br />
          <em>Put it to work.</em>
        </>
      }
      description="Browse deployment records supported by successful execution evidence. Open a contract, inspect its public methods, and review an action before signing."
      actions={
        <Link href="/deploy" className="sy-button sy-button-secondary">
          Deploy a contract ↗
        </Link>
      }
    >
      <div className="sy-filter-bar sy-discovery-filters" role="region" aria-label="Discovery filters">
        <div className="sy-field">
          <label htmlFor="discovery-network">Environment</label>
          <select
            id="discovery-network"
            value={network}
            onChange={(event) => setNetwork(event.target.value as NetworkId)}
          >
            {getRegistryNetworks().map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
                {item.status === 'retired' ? ' (historical)' : ''}
              </option>
            ))}
          </select>
        </div>
        <Field
          label="Application name or address"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Application name or 0x…"
          hint="Search by publisher-provided application name or a contract or deployer address prefix."
        />
        <div className="sy-field">
          <label htmlFor="discovery-sort">Order results</label>
          <select
            id="discovery-sort"
            value={sort}
            onChange={(event) => setSort(event.target.value)}
          >
            <option value="newest">Newest recorded first</option>
            <option value="oldest">Oldest recorded first</option>
            <option value="name">Application name A to Z</option>
          </select>
        </div>

        <Field
          label="Publisher category"
          value={categoryDraft}
          maxLength={60}
          onChange={(event) => setCategoryDraft(event.target.value)}
          placeholder="Exact category, for example Utilities"
          hint="Categories are supplied by publishers."
        />
        <div className="sy-field">
          <label htmlFor="discovery-maintenance">Publisher maintenance status</label>
          <select id="discovery-maintenance" value={maintenance} onChange={(event) => setMaintenance(event.target.value)}>
            <option value="">Any reported status</option>
            <option value="active">Active</option>
            <option value="maintenance">Maintenance</option>
            <option value="retired">Retired</option>
            <option value="unreported">Unreported</option>
          </select>
        </div>
        <div className="sy-discovery-filter-actions">
          <label className="sy-check">
            <input
              type="checkbox"
              checked={matched}
              onChange={(event) => setMatched(event.target.checked)}
            />
            Source matched to deployment
          </label>
          <Button variant="secondary" disabled={!search && !categoryDraft && !maintenance && !matched && sort === 'newest'} onClick={() => {
            setSearch('')
            setCategoryDraft('')
            setMaintenance('')
            setMatched(false)
            setSort('newest')
          }}>Clear filters</Button>
          <Button variant="secondary" disabled={busy} onClick={() => void load()}>
            {busy ? 'Refreshing...' : 'Refresh'}
          </Button>
        </div>
      </div>
      {!environment.writeEnabled && (
        <Notice title="Contract actions unavailable">
          {environment.unavailableReason ??
            'A qualified Intelligent Contract node is required before this environment can support reads and writes.'}{' '}
          Historical records do not establish current availability.
        </Notice>
      )}
      {environment.resetsExpected && (
        <p className="sy-caption">
          {environment.name} can reset. Every record retains its consensus environment and submitted
          transaction identity.
        </p>
      )}
      <div className="sy-section-heading">
        <h2>
          {total === null
            ? 'Recorded deployments'
            : `${total} recorded deployment${total === 1 ? '' : 's'}`}
        </h2>
        <p className="sy-caption">
          Confirmed records in Shipyard. Coverage is not a complete network index.
        </p>
      </div>
      {error && (
        <Notice title="Discovery could not load" error>
          {error}
        </Notice>
      )}
      {busy && !entries.length && (
        <div className="sy-catalog-grid">
          {[0, 1, 2, 3].map((item) => (
            <div className="sy-panel" key={item}>
              <Skeleton label="Loading recorded deployments" />
            </div>
          ))}
        </div>
      )}
      {!busy && !error && !entries.length && (
        <EmptyState
          title="No matching confirmed records"
          action={
            <Link className="sy-text-link" href="/templates">
              Explore the example library ↗
            </Link>
          }
        >
          This describes Shipyard&apos;s current records for these filters. It does not mean that no
          contracts exist on the environment.
        </EmptyState>
      )}
      <div className="sy-catalog-grid">
        {entries.map((item) => (
          <article className="sy-deployment-card sy-discovery-card" key={item.id}>
            <div className="sy-card-kicker">
              <span>{environment.name}</span>
              <Badge state="success">Deployment confirmed</Badge>
            </div>
            <h2>
              {item.applicationName ?? 'Contract'}{' '}
              <span>
                {item.address.slice(0, 8)}…{item.address.slice(-6)}
              </span>
            </h2>
            {item.applicationPurpose && (
              <p>
                {item.applicationPurpose.length > 280
                  ? item.applicationPurpose.slice(0, 280) + '…'
                  : item.applicationPurpose}
              </p>
            )}
            {item.applicationName && (
              <p className="sy-caption">
                Publisher-provided application information. Maintenance:{' '}
                {item.applicationMaintenance ?? 'unreported'}
                {item.applicationCategory ? ` · ${item.applicationCategory}` : ''}.
              </p>
            )}
            <code className="sy-full-address">{item.address}</code>
            <div className="sy-control-row">
              <Button
                variant="quiet"
                onClick={() => void copy(item.address)}
                aria-label={`Copy contract address ${item.address}`}
              >
                {copied === item.address ? 'Copied' : 'Copy address'}
              </Button>
              {item.verified && <Badge>Source matched</Badge>}
            </div>
            <dl className="sy-card-facts">
              <div>
                <dt>Deployer</dt>
                <dd>
                  {item.deployer
                    ? `${item.deployer.slice(0, 8)}…${item.deployer.slice(-6)}`
                    : 'Unavailable'}
                </dd>
              </div>
              <div>
                <dt>Runtime compatibility</dt>
                <dd>
                  {item.compatibility === 'schema-checked'
                    ? 'Schema checked'
                    : item.compatibility === 'execution-tested'
                      ? 'Execution tested'
                      : 'Not qualified'}
                </dd>
              </div>
              <div>
                <dt>Chain timestamp</dt>
                <dd>
                  {item.deployedAt ? new Date(item.deployedAt).toLocaleDateString() : 'Not exposed'}
                </dd>
              </div>
            </dl>
            <p className="sy-caption">
              {item.recordedUsage
                ? `${item.recordedUsage.successfulWrites} recorded successful writes from ${item.recordedUsage.submittingWallets} submitting wallets.`
                : 'Recorded usage unavailable.'}{' '}
              Counts cover Shipyard observations, not all network activity, unique people or
              customer retention.
            </p>
            <div className="sy-method-tags" aria-label="Recorded public methods">
              {item.methods.length ? (
                item.methods.slice(0, 6).map((method) => <span key={method}>{method}</span>)
              ) : (
                <p>No method schema recorded.</p>
              )}
              {item.methods.length > 6 && <span>+{item.methods.length - 6} more</span>}
            </div>
            <p className="sy-caption">
              Source matching identifies bytes from the recorded deployment. It is not an
              independent security review.
            </p>
            <div className="sy-stack sy-discovery-card-actions">
              <Link
                className="sy-button sy-button-primary"
                href={`/interact/${item.address}?network=${item.network}`}
              >
                Open current contract ↗
              </Link>
              <SaveDeployment deploymentId={item.id} />
            </div>
          </article>
        ))}
      </div>
      {next && (
        <div className="sy-pagination">
          <p className="sy-caption">
            Showing {entries.length}
            {total === null ? '' : ` of ${total}`} records.
          </p>
          <Button variant="secondary" disabled={busy} onClick={() => void load(next)}>
            {busy ? 'Loading more' : 'Load more deployments'}
          </Button>
        </div>
      )}
      <IndexCoverage network={network} />
      <ConfirmedActivity />
    </AppPage>
  )
}
