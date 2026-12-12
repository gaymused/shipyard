'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { RefreshCw } from 'lucide-react'

type Coverage = {
  trackedAddresses: number
  knownRecordedAddresses: number
  completedSnapshots: number
  blockedAddresses: number
  activeSnapshots: number
  checkedAt: string
  lastCompletedAt: string | null
}

export default function LiveCoverage() {
  const [data, setData] = useState<Coverage | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [visible, setVisible] = useState(false)
  const root = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!root.current || !('IntersectionObserver' in window)) { setVisible(true); return }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: '100px' })
    observer.observe(root.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!visible) return
    let controller: AbortController | undefined
    async function load() {
      if (document.hidden) return
      controller?.abort()
      controller = new AbortController()
      const signal = controller.signal
      setBusy(true)
      try {
        const response = await fetch('/api/registry/coverage?network=studionet', { cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) })
        if (!response.ok) throw new Error('Unavailable')
        const value = await response.json()
        if (!['trackedAddresses', 'knownRecordedAddresses', 'completedSnapshots', 'blockedAddresses', 'activeSnapshots'].every(key => Number.isSafeInteger(value[key]) && value[key] >= 0) || !Number.isFinite(Date.parse(value.checkedAt))) throw new Error('Invalid coverage')
        if (!signal.aborted) { setData(value); setError(false) }
      } catch { if (!signal.aborted) setError(true) }
      finally { if (!signal.aborted) setBusy(false) }
    }
    void load()
    const interval = window.setInterval(() => { void load() }, 60000)
    const resume = () => { if (!document.hidden) void load() }
    document.addEventListener('visibilitychange', resume)
    return () => { controller?.abort(); clearInterval(interval); document.removeEventListener('visibilitychange', resume) }
  }, [visible, refresh])
  const rows = data ? [
    ['Recorded addresses', data.knownRecordedAddresses],
    ['Tracked addresses', data.trackedAddresses],
    ['Completed snapshots', data.completedSnapshots],
    ['Snapshots in progress', data.activeSnapshots],
    ['Blocked addresses', data.blockedAddresses],
  ] as const : []
  const maximum = Math.max(1, ...rows.map(([, value]) => value))
  return (
    <section ref={root} className="sy-live-coverage" aria-labelledby="coverage-title">
      <div className="sy-section-heading"><div><p className="sy-eyebrow">Studionet registry</p><h2 id="coverage-title">Indexing progress</h2></div>
        <button type="button" className="sy-icon-button" aria-label="Refresh indexing progress" title="Refresh indexing progress" disabled={busy} onClick={() => setRefresh(value => value + 1)}><RefreshCw size={16} aria-hidden="true" /></button>
      </div>
      <p className="sy-caption">Current coverage of addresses recorded by Shipyard. Counts overlap and do not represent all GenLayer activity.</p>
      <div aria-live="polite" aria-busy={busy}>
        {error && <p className="sy-coverage-error">{data ? 'Refresh failed. The last retrieved snapshot is shown below.' : 'Indexing progress is unavailable. Retry to check again.'}</p>}
        {!data && !error && <p className="sy-caption">Loading indexing progress…</p>}
        {data && <>
          {data.knownRecordedAddresses === 0 && <p className="sy-caption">No addresses have been recorded for this environment.</p>}
          <dl className="sy-coverage-bars">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd><strong>{value.toLocaleString()}</strong><span aria-hidden="true" style={{ width: `${value / maximum * 100}%` }} /></dd></div>)}</dl>
          <p className="sy-caption">Retrieved <time dateTime={data.checkedAt}>{new Date(data.checkedAt).toLocaleString()}</time>. {data.lastCompletedAt && Number.isFinite(Date.parse(data.lastCompletedAt)) ? <>Last completed snapshot: <time dateTime={data.lastCompletedAt}>{new Date(data.lastCompletedAt).toLocaleString()}</time>.</> : 'No completed snapshot is recorded.'}</p>
        </>}
      </div>
      <Link href="/registry" className="sy-text-link">Explore the registry</Link>
    </section>
  )
}
