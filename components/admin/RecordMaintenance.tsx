'use client'
import { useState } from 'react'
import { Button, Notice } from '@/components/ui/Foundation'
export default function RecordMaintenance() {
  const [busy,setBusy]=useState(false)
  const [maintenance,setMaintenance]=useState<string|null>(null)
  const [after,setAfter]=useState<string|null>(null)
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
  )
}
