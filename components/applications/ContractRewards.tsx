'use client'
import { useEffect, useRef, useState } from 'react'
import { formatEther } from 'viem'
import { Button, Notice } from '@/components/ui/Foundation'
type Rewards = {
  status: string
  reason?: string
  checkedAt: string
  nftId?: string
  owner?: string
  feeRewardsAtomic?: string
  inflationRewardsAtomic?: string
  lastClaimedEpoch?: string
}
export default function ContractRewards({ deploymentId }: { deploymentId: string }) {
  const [data, setData] = useState<Rewards | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    active = useRef<AbortController | null>(null)
  useEffect(() => {
    setData(null)
    setError('')
    setBusy(false)
    return () => active.current?.abort()
  }, [deploymentId])
  async function inspect() {
    active.current?.abort()
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    setData(null)
    try {
      const response = await fetch(
        `/api/applications/rewards?deploymentId=${encodeURIComponent(deploymentId)}`,
        { cache: 'no-store', signal: controller.signal }
      )
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Rewards could not be inspected.')
      if (!controller.signal.aborted) setData(result)
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(cause instanceof Error ? cause.message : 'Rewards could not be inspected.')
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  return (
    <details className="sy-details">
      <summary>Contract NFT and reward visibility</summary>
      <div className="sy-stack">
        <p>
          Inspect supported on-chain reward data for this exact recorded deployment. Availability
          differs by network and runtime. Test and development GEN is not a fiat revenue estimate or
          guaranteed entitlement.
        </p>
        <Button variant="secondary" disabled={busy} onClick={() => void inspect()}>
          {busy ? 'Inspecting supported rewards…' : 'Inspect current reward data'}
        </Button>
        {error && (
          <Notice title="Reward inspection unavailable" error>
            {error}
          </Notice>
        )}
        {data && (
          <div role="status">
            {data.status === 'observed' ? (
              <>
                <p>Contract NFT {data.nftId}</p>
                <p className="sy-break">Current NFT owner: {data.owner}</p>
                <p>Observed fee rewards: {formatEther(BigInt(data.feeRewardsAtomic!))} GEN.</p>
                <p>
                  Observed inflation rewards across at most fifty finalized epochs:{' '}
                  {formatEther(BigInt(data.inflationRewardsAtomic!))} GEN.
                </p>
                <p>Last claimed epoch: {data.lastClaimedEpoch}.</p>
              </>
            ) : (
              <p>{data.reason}</p>
            )}
            <p className="sy-caption">
              Checked {new Date(data.checkedAt).toLocaleString()}. No wallet signature or claim
              transaction was requested.
            </p>
          </div>
        )}
      </div>
    </details>
  )
}
