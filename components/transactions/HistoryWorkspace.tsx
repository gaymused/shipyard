'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { isAddress } from 'viem'
import AppPage from '@/components/layout/AppPage'
import { Button, EmptyState, Notice, Skeleton, Table } from '@/components/ui/Foundation'
import { useAuth } from '@/components/providers/SiweAuthProvider'
import SignInButton from '@/components/auth/SignInButton'
import { NETWORKS, isNetworkId } from '@/lib/genlayer/networks'
import type { NetworkId } from '@/types'
import TransactionActivity from './TransactionActivity'
import ServerObservations from './ServerObservations'

type Confirmed = {
  id: string
  address: string
  txHash: string
  network: NetworkId
  environmentId: string
  deployedAt: number | null
  confirmedAt: string
  sourceMatched: boolean
  sourceHash: string | null
  evidence: 'finalized-successful'
}
type Legacy = { address: string; network: NetworkId; contractName: string }
const short = (value: string) => `${value.slice(0, 10)}…${value.slice(-6)}`

export default function HistoryWorkspace() {
  const { authenticated, sessionAddress } = useAuth()
  const [rows, setRows] = useState<Confirmed[]>([])
  const [legacy, setLegacy] = useState<Legacy[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [revision, refresh] = useState(0)
  useEffect(() => {
    try {
      const text = localStorage.getItem('gendeploy:deployments') ?? '[]'
      if (text.length > 1_048_576) return
      const records = JSON.parse(text)
      if (!Array.isArray(records)) return
      setLegacy(
        records
          .slice(0, 200)
          .filter(
            (item) =>
              item &&
              typeof item.address === 'string' &&
              isAddress(item.address) &&
              isNetworkId(item.network)
          )
          .map((item) => ({
            address: item.address,
            network: item.network,
            contractName:
              typeof item.contractName === 'string'
                ? item.contractName.slice(0, 120)
                : 'Saved contract',
          }))
      )
    } catch {
      /* Current transaction recovery remains independently available. */
    }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    setRows([])
    setError(null)
    if (!authenticated) {
      setLoading(false)
      return () => controller.abort()
    }
    setLoading(true)
    void (async () => {
      try {
        const response = await fetch('/api/history', {
          signal: controller.signal,
          cache: 'no-store',
        })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error ?? 'Confirmed history is unavailable.')
        if (!data.signedIn)
          throw new Error('Your session has expired. Sign in again to load address records.')
        if (!Array.isArray(data.deployments) || data.deployments.length > 200)
          throw new Error('The history response is unsupported.')
        for (const item of data.deployments)
          if (
            !item ||
            typeof item.id !== 'string' ||
            !isAddress(item.address) ||
            !isNetworkId(item.network) ||
            typeof item.environmentId !== 'string' ||
            !/^0x[0-9a-f]{64}$/i.test(item.txHash) ||
            item.evidence !== 'finalized-successful'
          )
            throw new Error('The history response contains an unsupported record.')
        if (!controller.signal.aborted) setRows(data.deployments)
      } catch (cause) {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : 'Confirmed history is unavailable.')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    })()
    return () => controller.abort()
  }, [authenticated, sessionAddress, revision])

  return (
    <AppPage
      eyebrow="ACTIVITY / HISTORY"
      title={
        <>
          Follow the <em>outcome.</em>
        </>
      }
      description="Resume browser submissions and inspect confirmed deployment records associated with your signed-in address."
      actions={
        <Button
          variant="secondary"
          onClick={() => refresh((value) => value + 1)}
          disabled={loading}
        >
          Refresh records
        </Button>
      }
    >
      <TransactionActivity />
      <ServerObservations />
      <section className="sy-panel sy-stack" aria-labelledby="confirmed-history-title">
        <div className="sy-section-heading">
          <div>
            <p className="sy-eyebrow">CONFIRMED RECORDS</p>
            <h2 id="confirmed-history-title">Recorded deployments.</h2>
          </div>
          <SignInButton />
        </div>
        <p className="sy-caption">
          These records require successful final execution. Up to 200 are shown. An address across
          environments does not establish a universal identity. Unconfirmed and earlier browser
          entries are shown independently.
        </p>
        {!authenticated ? (
          <EmptyState title="Sign in to load address records">
            Your wallet session identifies which address records to request. Browser recovery
            remains available above.
          </EmptyState>
        ) : loading ? (
          <Skeleton label="Loading confirmed deployments" />
        ) : error ? (
          <Notice title="Confirmed history unavailable" error>
            {error}
          </Notice>
        ) : rows.length === 0 ? (
          <EmptyState title="No confirmed records in Shipyard">
            A deployment may exist outside Shipyard’s coverage or still await reconciliation.
          </EmptyState>
        ) : (
          <Table
            caption="Confirmed deployments for the signed-in address"
            headings={['Contract', 'Environment', 'Source', 'Recorded', 'Action']}
            rows={rows.map((item) => [
              <div key="contract">
                <strong>{short(item.address)}</strong>
                <p className="sy-caption" title={item.txHash}>
                  Deployment {short(item.txHash)}
                </p>
              </div>,
              <div key="environment">
                {NETWORKS[item.network].name}
                <p className="sy-caption" title={item.environmentId}>
                  {short(item.environmentId)}
                </p>
              </div>,
              <div key="source">
                {item.sourceMatched
                  ? 'Exact bytes matched'
                  : item.sourceHash
                    ? 'Recorded source'
                    : 'Source unavailable'}
                <p className="sy-caption">No security audit implied</p>
              </div>,
              <time key="time" dateTime={item.confirmedAt}>
                {Number.isFinite(Date.parse(item.confirmedAt))
                  ? new Date(item.confirmedAt).toLocaleDateString()
                  : 'Unknown'}
              </time>,
              <Link
                key="open"
                className="sy-text-link"
                href={`/interact/${item.address}?network=${item.network}&from=history`}
              >
                Open current contract ↗
              </Link>,
            ])}
          />
        )}
      </section>
      {legacy.length > 0 && (
        <section className="sy-panel sy-stack" style={{ marginTop: 28 }}>
          <div>
            <p className="sy-eyebrow">EARLIER BROWSER RECORDS</p>
            <h2>Saved contract references.</h2>
          </div>
          <p className="sy-caption">
            These entries were saved locally by an earlier workflow. They are references, not
            independent evidence of successful execution, ownership, or current availability.
          </p>
          <Table
            caption="Earlier browser references, up to 200 entries"
            headings={['Saved label', 'Address', 'Environment', 'Action']}
            rows={legacy.map((item) => [
              item.contractName,
              short(item.address),
              NETWORKS[item.network].name,
              <Link
                key="open"
                className="sy-text-link"
                href={`/interact/${item.address}?network=${item.network}&from=history`}
              >
                Inspect current contract ↗
              </Link>,
            ])}
          />
        </section>
      )}
    </AppPage>
  )
}
