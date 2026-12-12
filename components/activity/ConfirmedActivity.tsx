'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { isAddress } from 'viem'
import { isNetworkId, NETWORKS } from '@/lib/genlayer/networks'
import { Button, EmptyState, Notice, Skeleton, Table } from '@/components/ui/Foundation'
import type { ActivityItem } from '@/lib/activity/feed'

export default function ConfirmedActivity() {
  const [items, setItems] = useState<ActivityItem[]>([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [revision, refresh] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setBusy(true)
    setError(null)
    void (async () => {
      try {
        const response = await fetch('/api/activity', { signal: controller.signal })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error ?? 'Confirmed activity is unavailable.')
        if (
          !Array.isArray(data.items) ||
          data.items.length > 25 ||
          data.items.some(
            (item: ActivityItem) =>
              !item ||
              item.kind !== 'deployed' ||
              !isAddress(item.address) ||
              !isNetworkId(item.network) ||
              typeof item.deploymentId !== 'string' ||
              typeof item.environmentId !== 'string' ||
              !Number.isFinite(Date.parse(item.at))
          )
        )
          throw new Error('The activity response contains unsupported records.')
        if (!controller.signal.aborted) setItems(data.items)
      } catch (cause) {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : 'Confirmed activity is unavailable.')
      } finally {
        if (!controller.signal.aborted) setBusy(false)
      }
    })()
    return () => controller.abort()
  }, [revision])
  return (
    <section
      className="sy-panel sy-stack"
      style={{ marginTop: 32 }}
      aria-labelledby="recent-confirmed-activity"
    >
      <div className="sy-section-heading">
        <div>
          <p className="sy-eyebrow">RECENT / CONFIRMED</p>
          <h2 id="recent-confirmed-activity">Deployments recorded.</h2>
        </div>
        <Button variant="quiet" disabled={busy} onClick={() => refresh((value) => value + 1)}>
          Refresh activity
        </Button>
      </div>
      <p className="sy-caption">
        The latest 25 successful finalized deployments recorded by Shipyard. Times show when a
        record was confirmed here. This is not a complete network feed.
      </p>
      {busy ? (
        <Skeleton label="Loading confirmed activity" />
      ) : error ? (
        <Notice title="Activity unavailable" error>
          {error}
        </Notice>
      ) : !items.length ? (
        <EmptyState title="No confirmed activity recorded">
          Newly confirmed deployment records will appear here.
        </EmptyState>
      ) : (
        <Table
          caption="Recently recorded deployments"
          headings={['Contract', 'Environment', 'Recorded', 'Action']}
          rows={items.map((item) => [
            `${item.address.slice(0, 10)}…${item.address.slice(-6)}`,
            isNetworkId(item.network) ? NETWORKS[item.network].name : item.network,
            <time key="time" dateTime={item.at}>
              {new Date(item.at).toLocaleString()}
            </time>,
            <Link
              key="open"
              className="sy-text-link"
              href={`/interact/${item.address}?network=${item.network}`}
            >
              Inspect current contract ↗
            </Link>,
          ])}
        />
      )}
    </section>
  )
}
