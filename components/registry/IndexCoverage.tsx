'use client'
import { useEffect, useState } from 'react'
import type { NetworkId } from '@/types'
type Coverage = {
  trackedAddresses: number
  knownRecordedAddresses: number
  completedSnapshots: number
  blockedAddresses: number
  activeSnapshots: number
  oldestCompletedAt: string | null
  lastCompletedAt: string | null
  snapshotEntriesExcluded: number
}
export default function IndexCoverage({ network }: { network: NetworkId }) {
  const [coverage, setCoverage] = useState<Coverage | null>(null),
    [unavailable, setUnavailable] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setCoverage(null)
    setUnavailable(false)
    void fetch(`/api/registry/coverage?network=${network}`, {
      signal: controller.signal,
      cache: 'no-store'
    })
      .then(async (response) => {
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!controller.signal.aborted) setCoverage(data)
      })
      .catch(() => {
        if (!controller.signal.aborted) setUnavailable(true)
      })
    return () => controller.abort()
  }, [network])
  return (
    <details className="sy-details">
      <summary>Index coverage and freshness</summary>
      <div className="sy-stack">
        <p>
          Discovery includes confirmed Shipyard records. Background inspection covers known recorded
          Studio deployment addresses. It does not enumerate every application or transaction on
          GenLayer.
        </p>
        {!coverage ? (
          <p>
            {unavailable
              ? 'Current indexing progress is unavailable. No coverage or freshness is inferred.'
              : 'Loading indexing progress…'}
          </p>
        ) : (
          <>
            <p>
              {coverage.trackedAddresses} tracked addresses of {coverage.knownRecordedAddresses}{' '}
              recorded; {coverage.completedSnapshots} with a completed history snapshot;{' '}
              {coverage.activeSnapshots} snapshots in progress; {coverage.blockedAddresses} blocked.
            </p>
            <p>
              Last completed:{' '}
              {coverage.lastCompletedAt
                ? new Date(coverage.lastCompletedAt).toLocaleString()
                : 'Not yet recorded'}
              . Oldest completed address snapshot:{' '}
              {coverage.oldestCompletedAt
                ? new Date(coverage.oldestCompletedAt).toLocaleString()
                : 'Not yet recorded'}
              .
            </p>
            <p>
              {coverage.snapshotEntriesExcluded} inspected entries excluded from the latest address
              snapshots. Exclusion is not a confirmed contract outcome.
            </p>
          </>
        )}
        <p className="sy-caption">
          The source has no pagination. Snapshots accept at most 2,000 transactions within a 1 MiB
          response. Oversized histories and environment resets block progress visibly. A bounded
          daily fallback and explicit maintenance batches do not establish continuous monitoring or
          network-wide freshness.
        </p>
      </div>
    </details>
  )
}
