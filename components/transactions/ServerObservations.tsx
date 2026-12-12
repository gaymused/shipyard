'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useAuth } from '@/components/providers/SiweAuthProvider'
import { isNetworkId, NETWORKS } from '@/lib/genlayer/networks'
import { Button, EmptyState, Notice, Skeleton, Table } from '@/components/ui/Foundation'

type Observation = {
  environment_id: string
  tx_id: string
  kind: string
  address: string | null
  method: string | null
  phase: string
  successful: boolean
  observed_at: string
  consensus_environments: { network: string }
}
export default function ServerObservations() {
  const auth = useAuth()
  const [rows, setRows] = useState<Observation[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null),
    [revision, refresh] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setRows([])
    setError(null)
    if (!auth.authenticated) return () => controller.abort()
    setBusy(true)
    void (async () => {
      try {
        const response = await fetch('/api/transactions', {
          signal: controller.signal,
          cache: 'no-store',
        })
        const result = await response.json()
        if (!response.ok)
          throw new Error(result.error ?? 'Server transaction observations are unavailable.')
        if (
          !Array.isArray(result.transactions) ||
          result.transactions.length > 200 ||
          result.transactions.some(
            (item: Observation) =>
              !item ||
              !/^0x[0-9a-f]{64}$/i.test(item.tx_id) ||
              typeof item.phase !== 'string' ||
              !isNetworkId(item.consensus_environments?.network)
          )
        )
          throw new Error('The transaction observation response is unsupported.')
        if (!controller.signal.aborted) setRows(result.transactions)
      } catch (cause) {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : 'Observations are unavailable.')
      } finally {
        if (!controller.signal.aborted) setBusy(false)
      }
    })()
    return () => controller.abort()
  }, [auth.authenticated, auth.sessionAddress, revision])
  if (!auth.authenticated) return null
  return (
    <section className="sy-panel sy-stack" style={{ marginTop: 28 }}>
      <div className="sy-section-heading">
        <div>
          <p className="sy-eyebrow">SERVER / TRANSACTIONS</p>
          <h2>Stored lifecycle observations.</h2>
        </div>
        <Button variant="quiet" disabled={busy} onClick={() => refresh((value) => value + 1)}>
          Reload observations
        </Button>
      </div>
      <p className="sy-caption">
        Up to 200 RPC-backed observations for your signed-in address. Use “Sync server observation”
        on a browser write record to refresh it. Nonfinal server states can become stale. This table
        does not reconstruct missing fee quotes, arguments, or recovery authority.
      </p>
      {busy ? (
        <Skeleton label="Loading server transaction observations" />
      ) : error ? (
        <Notice title="Server observations unavailable" error>
          {error}
        </Notice>
      ) : !rows.length ? (
        <EmptyState title="No stored observations for this address">
          Browser recovery remains available independently. Signed-in writes can be synchronized
          from their browser record.
        </EmptyState>
      ) : (
        <Table
          caption="Stored transaction observations for the signed-in address"
          headings={['Transaction', 'Environment', 'Action', 'Last observed outcome', 'Inspect']}
          rows={rows.map((item) => {
            const network = item.consensus_environments.network
            return [
              <code key="id" title={item.tx_id}>
                {item.tx_id.slice(0, 12)}…{item.tx_id.slice(-6)}
              </code>,
              isNetworkId(network) ? NETWORKS[network].name : network,
              item.kind === 'deploy' ? 'Deployment' : (item.method ?? 'Write; method unavailable'),
              <div key="phase">
                {item.phase}
                {item.successful ? ' · execution succeeded' : ''}
                <p className="sy-caption">{new Date(item.observed_at).toLocaleString()}</p>
              </div>,
              item.address && /^0x[0-9a-f]{40}$/i.test(item.address) ? (
                <Link
                  key="open"
                  className="sy-text-link"
                  href={`/interact/${item.address}?network=${network}&from=history`}
                >
                  Current contract ↗
                </Link>
              ) : (
                'Target unavailable'
              ),
            ]
          })}
        />
      )}
    </section>
  )
}
