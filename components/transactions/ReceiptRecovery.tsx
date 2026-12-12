'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Button, Notice } from '@/components/ui/Foundation'

type Guidance = {
  status: string
  actions: string[]
  checkedAt: string
  reason: string
  appealCharge?: string | null
  topUpDeposit?: string | null
}
export default function ReceiptRecovery({
  environmentId,
  hash
}: {
  environmentId: string
  hash: string
}) {
  const [result, setResult] = useState<Guidance | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => {
    setResult(null)
    setError('')
    setBusy(false)
    return () => active.current?.abort()
  }, [environmentId, hash])
  async function inspect() {
    active.current?.abort()
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const response = await fetch(
        `/api/receipts/recovery?environmentId=${encodeURIComponent(environmentId)}&hash=${encodeURIComponent(hash)}`,
        { cache: 'no-store', signal: controller.signal }
      )
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Recovery guidance is unavailable.')
      if (!controller.signal.aborted) setResult(data)
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(cause instanceof Error ? cause.message : 'Recovery guidance is unavailable.')
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  return (
    <div className="sy-stack">
      <Button variant="secondary" disabled={busy} onClick={() => void inspect()}>
        {busy ? 'Checking current recovery…' : 'Check current recovery'}
      </Button>
      {error && (
        <Notice title="Recovery check unavailable" error>
          {error}
        </Notice>
      )}
      {result && (
        <div role="status" className="sy-stack">
          <p>{result.reason}</p>
          {!!result.actions.length && (
            <>
              <p>Supported now: {result.actions.join(', ')}.</p>
              {result.appealCharge && (
                <p>Current appeal charge: {result.appealCharge} atomic GEN units.</p>
              )}
              {result.topUpDeposit && (
                <p>Current top-up deposit: {result.topUpDeposit} atomic GEN units.</p>
              )}
              <Link className="sy-text-link" href="/history">
                Open transaction history for wallet review ↗
              </Link>
            </>
          )}
          <p className="sy-caption">
            Checked {new Date(result.checkedAt).toLocaleString()}. Guidance can expire. No recovery
            action was submitted. The downloaded receipt remains unchanged.
          </p>
        </div>
      )}
    </div>
  )
}
