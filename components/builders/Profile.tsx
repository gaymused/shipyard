'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { isAddress } from 'viem'
import Link from 'next/link'
import AppPage from '@/components/layout/AppPage'
import { Badge, Button, EmptyState, Notice, Skeleton, Table } from '@/components/ui/Foundation'
import { isNetworkId, NETWORKS } from '@/lib/genlayer/networks'

type ProfileData = {
  wallet: string
  profile: {
    display_name: string | null
    contracts_deployed: number
    contracts_verified: number
  } | null
  deployments: {
    id: string
    address: string
    network: string
    source_matched: boolean
    confirmed_at: string
    environment_id: string
    source_hash: string | null
    compatibility: string
  }[]
}
export default function Profile() {
  const params = useParams<{ wallet: string }>(),
    wallet = params.wallet
  const [data, setData] = useState<ProfileData | null>(null),
    [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true),
    [revision, setRevision] = useState(0),
    [copied, setCopied] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setData(null)
    setError(null)
    setLoading(true)
    if (!isAddress(wallet)) {
      setError('This profile requires a valid deployer address.')
      setLoading(false)
      return
    }
    void (async () => {
      try {
        const response = await fetch(`/api/builders/${wallet}`, { signal: controller.signal })
        const result = await response.json()
        if (!response.ok) throw new Error(result.error ?? 'The deployment profile is unavailable.')
        if (!controller.signal.aborted) setData(result)
      } catch (cause) {
        if (!controller.signal.aborted)
          setError(
            cause instanceof Error ? cause.message : 'The deployment profile is unavailable.'
          )
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    })()
    return () => controller.abort()
  }, [wallet, revision])
  async function copy() {
    try {
      await navigator.clipboard.writeText(wallet)
      setCopied(true)
    } catch {
      setError('The address could not be copied. Select and copy the displayed text instead.')
    }
  }
  return (
    <AppPage
      eyebrow="EXPLORE / DEPLOYER RECORDS"
      title={
        <>
          {data?.profile?.display_name ?? 'A record of work.'}
          <br />
          <em>Evidence in context.</em>
        </>
      }
      description="Confirmed deployments and exact source matches associated with this address in Shipyard. Address records across environments do not establish a universal identity."
      actions={
        <Link href="/builders" className="sy-button sy-button-secondary">
          All deployers ↗
        </Link>
      }
    >
      <div className="sy-control-row">
        <code className="sy-full-address">{wallet}</code>
        <Button variant="quiet" onClick={() => void copy()}>
          {copied ? 'Copied' : 'Copy address'}
        </Button>
        <Button
          variant="quiet"
          disabled={loading}
          onClick={() => setRevision((value) => value + 1)}
        >
          Refresh
        </Button>
      </div>
      {loading ? (
        <Skeleton label="Loading confirmed deployer records" />
      ) : error ? (
        <Notice title="Profile could not load" error>
          {error}
        </Notice>
      ) : (
        data && (
          <>
            <div className="sy-stat-grid">
              <div>
                <p>Confirmed deployments</p>
                <strong>{data.profile?.contracts_deployed ?? 0}</strong>
                <span>
                  Unique environment, created address, and deployment transaction records.
                </span>
              </div>
              <div>
                <p>Exact source matches</p>
                <strong>{data.profile?.contracts_verified ?? 0}</strong>
                <span>Submitted source matched to recorded deployment bytes.</span>
              </div>
              <div>
                <p>Coverage</p>
                <strong>{data.deployments.length}</strong>
                <span>Up to 100 recent records shown. This is not a complete network index.</span>
              </div>
            </div>
            <Notice title="What these facts establish">
              A confirmed deployment establishes a successful finalized transaction and its
              deployer. A source match identifies code bytes. Neither is an independent security
              audit, a verified person, or a revenue claim.
            </Notice>
            {data.deployments.length ? (
              <Table
                caption="Confirmed deployment records"
                headings={['Contract', 'Environment', 'Source identity', 'Recorded']}
                rows={data.deployments.map((item) => [
                  <Link
                    className="sy-text-link"
                    key="contract"
                    href={`/interact/${item.address}?network=${item.network}`}
                  >
                    {item.address.slice(0, 10)}…{item.address.slice(-6)} ↗
                  </Link>,
                  isNetworkId(item.network) ? NETWORKS[item.network].name : item.network,
                  <div key="source">
                    <Badge state={item.source_matched ? 'success' : 'neutral'}>
                      {item.source_matched ? 'Source matched' : 'Not matched'}
                    </Badge>
                    <details className="sy-details">
                      <summary>Deployment identity</summary>
                      <p className="sy-full-address">{item.environment_id}</p>
                      <p className="sy-full-address">
                        {item.source_hash ?? 'Source identity unavailable'}
                      </p>
                    </details>
                  </div>,
                  new Date(item.confirmed_at).toLocaleDateString(),
                ])}
              />
            ) : (
              <EmptyState title="No confirmed deployments recorded">
                Older analytics or profile counters are preserved separately and cannot create
                confirmed records.
              </EmptyState>
            )}
          </>
        )
      )}
    </AppPage>
  )
}
