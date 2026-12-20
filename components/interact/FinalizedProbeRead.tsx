'use client'

import { useState } from 'react'
import type { ProbeDeployment } from '@/lib/genlayer/finalized-read-probes'

export default function FinalizedProbeRead({ network, address }: { network: ProbeDeployment; address: string }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [source, setSource] = useState<string | null>(null)
  async function read() {
    setBusy(true)
    setMessage('')
    setSource(null)
    try {
      const response = await fetch(`/api/networks/finalized-probe?network=${network}`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000),
      })
      const result = await response.json()
      if (!response.ok || result.network !== network || result.address !== address ||
          result.finality !== 'finalized' || typeof result.value !== 'string') throw new Error()
      if (typeof result.source !== 'string' || result.source.length > 2048 || result.sourceHash !== '0xd07fc7ae319625b94865b431e2d344879a303bbed222fe21e6fa62c49135fccd') throw new Error()
      setMessage(result.value)
      setSource(result.source)
    } catch {
      setMessage('The finalized contract read could not be verified. Try again when the read service is available.')
    } finally {
      setBusy(false)
    }
  }
  return <section className="sy-stack" aria-label="Finalized test contract">
    <p>Read the finalized <code>get_value</code> result from this Shipyard test contract. General contract methods require runtime qualification.</p>
    <button type="button" className="sy-button" disabled={busy} onClick={() => void read()}>
      {busy ? 'Reading…' : 'Read finalized test value'}
    </button>
    <p role="status">{message}</p>
    {source && <details><summary>Verified finalized source and schema</summary>
      <p>This hash-pinned test contract exposes get_value as a read. set_value and fail are schema descriptions only; writes remain disabled.</p>
      <pre style={{ overflowX: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><code>{source}</code></pre>
    </details>}
  </section>
}
