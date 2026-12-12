'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import type { NetworkActivity } from '@/lib/genlayer/network-activity'

export default function NetworkActivityChart() {
  const title = useId()
  const root = useRef<HTMLElement>(null)
  const [visible, setVisible] = useState(false)
  const [data, setData] = useState<NetworkActivity | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [now, setNow] = useState(0)
  useEffect(() => {
    if (!root.current || !('IntersectionObserver' in window)) { setVisible(true); return }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: '150px' })
    observer.observe(root.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!visible) return
    let controller: AbortController | undefined
    let running = false
    async function load() {
      if (document.hidden || running) return
      running = true
      controller = new AbortController()
      const signal = controller.signal
      setBusy(true)
      setNow(Date.now())
      try {
        const response = await fetch('/api/network-activity?network=genlayer-testnet', { cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]) })
        if (!response.ok) throw new Error('Unavailable')
        const value: NetworkActivity = await response.json()
        if (value.network !== 'genlayer-testnet' || value.chainId !== 4221 || !Number.isFinite(Date.parse(value.checkedAt)) || !Array.isArray(value.blocks) || value.blocks.length < 1 || value.blocks.length > 24 || !value.blocks.every(item => Number.isSafeInteger(item.number) && item.number >= 0 && Number.isSafeInteger(item.timestamp) && item.timestamp > 0 && Number.isSafeInteger(item.transactions) && item.transactions >= 0)) throw new Error('Invalid activity')
        if (!signal.aborted) { setData(value); setError(false) }
      } catch { if (!signal.aborted) setError(true) }
      finally { running = false; if (!signal.aborted) setBusy(false) }
    }
    void load()
    const timer = window.setInterval(() => { void load() }, 30000)
    const resume = () => { if (!document.hidden) void load() }
    document.addEventListener('visibilitychange', resume)
    return () => { controller?.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', resume) }
  }, [visible, refresh])
  const first = data?.blocks[0]
  const latest = data?.blocks.at(-1)
  const maximum = Math.ceil(Math.max(2, ...(data?.blocks.map(item => item.transactions) ?? [])) / 2) * 2
  const total = data?.blocks.reduce((sum, item) => sum + item.transactions, 0) ?? 0
  const stale = data && (now - Date.parse(data.checkedAt) > 90000 || (latest && now / 1000 - latest.timestamp > 600))
  return <figure ref={root} className="sy-network-chart" aria-labelledby={title}>
    <div className="sy-chart-heading"><div><p className="sy-eyebrow">GenLayer testnet L2 · Chain 4221</p><h3 id={title}>Live network activity</h3></div>
      <button type="button" className="sy-icon-button" aria-label="Refresh network activity" title="Refresh network activity" disabled={busy} onClick={() => setRefresh(value => value + 1)}><RefreshCw size={16} aria-hidden="true" /></button>
    </div>
    <p className="sy-chart-scope">Transactions per block on the shared Clarke and Bradbury settlement chain.</p>
    <div aria-live="polite" aria-busy={busy} className="sy-chart-status">
      {error ? <p>{data ? 'Refresh failed. Showing the last retrieved blocks.' : 'Network activity is unavailable. Retry to load the chart.'}</p> : !data ? <p>Loading recent blocks…</p> : stale ? <p>No recent block data. Check the timestamps below.</p> : <p>Updates every 30 seconds while visible.</p>}
    </div>
    {data && first && latest && <>
      <p className="sy-chart-total"><strong>{total.toLocaleString()}</strong> transactions in {data.blocks.length} blocks</p>
      <svg viewBox="0 0 480 200" role="img" aria-label={`Transactions per block, blocks ${first.number} to ${latest.number}. ${total} transactions in total.`}>
        <defs><pattern id={`${title}-pattern`} patternUnits="userSpaceOnUse" width="4" height="4"><rect width="2" height="2" fill="currentColor" /><rect x="2" y="2" width="2" height="2" fill="currentColor" /></pattern></defs>
        {[0, .5, 1].map(fraction => <g key={fraction}><line x1="36" x2="476" y1={170 - fraction * 144} y2={170 - fraction * 144} className="sy-chart-grid" /><text x="28" y={174 - fraction * 144} textAnchor="end">{Math.round(maximum * fraction)}</text></g>)}
        {data.blocks.map((item, index) => {
          const slot = 440 / data.blocks.length
          const height = item.transactions / maximum * 144
          return <rect key={item.hash} x={36 + index * slot + 2} y={170 - height} width={Math.max(1, slot - 4)} height={height} fill={`url(#${title}-pattern)`}><title>Block {item.number}: {item.transactions} transactions</title></rect>
        })}
        <text x="36" y="192">#{first.number}</text><text x="476" y="192" textAnchor="end">#{latest.number}</text>
      </svg>
      {total === 0 && <p className="sy-chart-scope">The retrieved blocks contain no transactions.</p>}
      <p className="sy-chart-timestamp">Retrieved <time dateTime={data.checkedAt}>{new Date(data.checkedAt).toLocaleTimeString()}</time>. Latest block: <time dateTime={new Date(latest.timestamp * 1000).toISOString()}>{new Date(latest.timestamp * 1000).toLocaleString()}</time>. Recent blocks can change before finality.</p>
      <details><summary>View block data</summary><div className="sy-chart-table"><table><caption>Transactions recorded in each retrieved block</caption><thead><tr><th scope="col">Block</th><th scope="col">Time (UTC)</th><th scope="col">Transactions</th></tr></thead><tbody>{data.blocks.map(item => <tr key={item.hash}><td><a href={`https://scan.testnet-chain.genlayer.com/block/${item.number}`} target="_blank" rel="noreferrer">{item.number}</a></td><td>{new Date(item.timestamp * 1000).toISOString().slice(11, 19)}</td><td>{item.transactions}</td></tr>)}</tbody></table></div></details>
    </>}
    <figcaption className="sy-chart-source">Source: <a href="https://scan.testnet-chain.genlayer.com" target="_blank" rel="noreferrer">GenLayer Chain</a> public RPC. Counts include protocol transactions, not only Intelligent Contract actions. Studionet activity is not included.</figcaption>
  </figure>
}
