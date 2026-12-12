'use client'

import { useEffect, useState } from 'react'
import { getAllNetworks } from '@/lib/genlayer/networks'
import { verifyNetwork } from '@/lib/genlayer/capabilities'
import { Badge } from '@/components/ui/Foundation'

const environments = getAllNetworks().filter(network => network.status !== 'retired' && network.id !== 'localnet')
type Result = { ready: boolean; checkedAt: string }

export default function EnvironmentStatus() {
  const [results, setResults] = useState<Record<string, Result>>({})
  const [run, setRun] = useState(0)
  const [checking, setChecking] = useState(true)
  useEffect(() => {
    const controller = new AbortController()
    setChecking(true)
    void Promise.all(environments.filter(network => network.writeEnabled).map(async network => {
      let ready = false
      try { await verifyNetwork(network.id, AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])); ready = true } catch { /* Report a failed check, not a confirmed outage. */ }
      if (!controller.signal.aborted) setResults(previous => ({ ...previous, [network.id]: { ready, checkedAt: new Date().toISOString() } }))
    })).finally(() => { if (!controller.signal.aborted) setChecking(false) })
    return () => controller.abort()
  }, [run])
  return <section aria-labelledby="environment-status-title">
    <div className="sy-section-heading"><h2 id="environment-status-title">Environment readiness</h2><button type="button" className="sy-button sy-button-secondary" disabled={checking} onClick={() => setRun(value => value + 1)}>{checking ? 'Checking…' : 'Check again'}</button></div>
    <p>These read-only checks run from your browser. A failed check can reflect your connection or an unavailable capability; it does not establish a network-wide outage. This page does not measure uptime.</p>
    <ul className="sy-environment-list" aria-live="polite" aria-busy={checking}>
      {environments.map(network => {
        const result = results[network.id]
        return <li key={network.id}><div><strong>{network.name}</strong><p>{network.writeEnabled ? network.description : network.unavailableReason}</p>{result && <p>Checked <time dateTime={result.checkedAt}>{new Date(result.checkedAt).toLocaleString()}</time></p>}</div><Badge state={!network.writeEnabled ? 'neutral' : checking ? 'pending' : result?.ready ? 'success' : 'error'}>{!network.writeEnabled ? 'Not configured' : checking ? 'Checking' : result?.ready ? 'Ready' : 'Check failed'}</Badge></li>
      })}
    </ul>
    <p>Localnet runs on your own computer and is not included in public service checks. Configure and inspect it in Shipyard settings.</p>
  </section>
}
