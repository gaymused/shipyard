'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import AppPage from '@/components/layout/AppPage'
import { Button, EmptyState, Field, Notice, Skeleton, Table } from '@/components/ui/Foundation'
import type { BuilderEntry } from '@/lib/records/builders-route'

export default function Directory() {
  const [builders, setBuilders] = useState<BuilderEntry[]>([]),
    [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true),
    [error, setError] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    void (async () => {
      try {
        const response = await fetch('/api/builders', { signal: controller.signal })
        const data = await response.json()
        if (!response.ok || !Array.isArray(data))
          throw new Error(data.error ?? 'The deployer directory is unavailable.')
        if (!controller.signal.aborted) setBuilders(data)
      } catch (cause) {
        if (!controller.signal.aborted)
          setError(
            cause instanceof Error ? cause.message : 'The deployer directory is unavailable.'
          )
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    })()
    return () => controller.abort()
  }, [revision])
  const filtered = builders.filter((item) =>
    `${item.wallet} ${item.displayName ?? ''}`.toLowerCase().includes(query.toLowerCase())
  )
  return (
    <AppPage
      eyebrow="EXPLORE / DEPLOYERS"
      title={
        <>
          The addresses
          <br />
          <em>behind the work.</em>
        </>
      }
      description="Explore deployer addresses associated with confirmed records in Shipyard. Source matches establish byte identity, not an independent review of the code."
    >
      <div className="sy-filter-bar">
        <Field
          label="Filter the loaded directory"
          placeholder="Address or display name"
          value={query}
          maxLength={100}
          onChange={(event) => setQuery(event.target.value)}
          hint="This view contains up to 100 address records."
        />
        <Button
          variant="quiet"
          disabled={loading}
          onClick={() => setRevision((value) => value + 1)}
        >
          Refresh
        </Button>
      </div>
      <p className="sy-caption">
        An address can have different meaning across environments, especially for contract wallets.
        These records are not universal identity verification. Display names are metadata.
      </p>
      {loading ? (
        <Skeleton label="Loading deployer records" />
      ) : error ? (
        <Notice title="Directory could not load" error>
          {error}
        </Notice>
      ) : filtered.length ? (
        <Table
          caption={`${filtered.length} matching address records`}
          headings={[
            'Deployer address',
            'Confirmed deployments',
            'Exact source matches',
            'Profile',
          ]}
          rows={filtered.map((item) => [
            <div key="address">
              <strong>{item.displayName ?? 'Deployer address'}</strong>
              <code className="sy-full-address">{item.wallet}</code>
            </div>,
            item.contractsDeployed,
            item.contractsVerified,
            <Link key="profile" className="sy-text-link" href={`/builders/${item.wallet}`}>
              View records ↗
            </Link>,
          ])}
        />
      ) : (
        <EmptyState
          title="No matching confirmed records"
          action={
            <Link className="sy-text-link" href="/registry">
              Discover recorded contracts ↗
            </Link>
          }
        >
          The directory is derived from confirmed deployment evidence. Browser analytics cannot
          create a profile or source-match count.
        </EmptyState>
      )}
    </AppPage>
  )
}
