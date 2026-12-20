'use client'

import { useEffect, useState } from 'react'
import { FAUCET_PUBLIC_DEFAULTS } from '@/lib/faucets/public-policy'
import './managed.css'

type Observation = { treasury: string | null; balance: null | { balanceBaseUnits: string; checkedAt: string } }

export default function ManagedFaucet() {
  const [observation, setObservation] = useState<Observation | null>(null)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    const abort = new AbortController()
    setLoading(true)
    void fetch('/api/faucet/status', { signal: abort.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error()
        const value = await response.json()
        if (!abort.signal.aborted && value.claimsEnabled === false) setObservation(value)
      }).catch(() => {}).finally(() => { if (!abort.signal.aborted) setLoading(false) })
    return () => abort.abort()
  }, [])
  const balance = observation?.balance
  const formattedBalance = balance && /^(0|[1-9][0-9]*)$/.test(balance.balanceBaseUnits)
    ? `${BigInt(balance.balanceBaseUnits) / 10n ** 18n}.${(BigInt(balance.balanceBaseUnits) % 10n ** 18n).toString().padStart(18, '0')}` : null
  return <section className="px-section sy-managed-faucet" aria-labelledby="managed-faucet-title">
    <div className="sy-faucet-intro"><div><p className="px-kicker">Shipyard managed faucet</p>
      <h2 id="managed-faucet-title">Test GEN.<br />A shared starting point.</h2>
      <p>One GenLayer testnet treasury supports Clarke and Bradbury on chain 4221. Public claims are awaiting operational qualification.</p></div>
      <div className="sy-claim-panel"><p className="px-kicker">Proposed public claim policy</p><strong>1 GEN</strong><p>Every seven days per verified GitHub account and receiving wallet.</p>
        <button className="px-button" disabled>Public claims unavailable</button>
        <p>GitHub OAuth, a verified wallet and Turnstile are required before claims can open.</p></div></div>
    <dl className="sy-faucet-metrics">
      <div><dt>Treasury balance</dt><dd>{loading ? 'Checking…' : formattedBalance ? `${formattedBalance} GEN` : 'Unavailable'}</dd><small>{balance ? `Observed ${new Date(balance.checkedAt).toLocaleString()}` : 'A public treasury has not been qualified.'}</small></div>
      <div><dt>Total finalized distribution</dt><dd>Unavailable</dd><small>Published after a public distribution journal is qualified.</small></div>
      <div><dt>Unique recipient wallets</dt><dd>Unavailable</dd><small>Counts use finalized payouts.</small></div>
      <div><dt>Daily claim capacity</dt><dd>Claims paused</dd><small>Proposed maximum {FAUCET_PUBLIC_DEFAULTS.dailyClaims} claims and 50 GEN.</small></div>
    </dl>
    <div className="sy-faucet-history"><div><h3>Distribution history</h3><p>Daily and weekly charts will use finalized public payouts. No public distribution history is available.</p>
      <div className="sy-faucet-chart-empty" role="status">Awaiting a qualified public journal</div></div>
      <div><h3>Your claims</h3><p>Sign-in and claims open after hosted identity and payout controls pass qualification.</p>
        <dl><dt>Next eligible claim</dt><dd>Authentication unavailable</dd><dt>Personal claim history</dt><dd>Unavailable</dd><dt>Network</dt><dd>GenLayer Chain Testnet · 4221</dd><dt>Treasury health</dt><dd>{balance ? 'Balance observed; payouts paused' : 'Unavailable'}</dd></dl></div></div>
    <details><summary>Proposed distribution and eligibility limits</summary><ul>
      <li>GitHub accounts must be at least 30 days old. Stable account identifiers are used for cooldowns.</li>
      <li>Account and wallet cooldowns each last seven days. Switching either does not reset the other.</li>
      <li>Daily limits are 50 claims and 50 GEN. The rolling seven-day distribution limit is 350 GEN.</li>
      <li>A 10 GEN treasury reserve is proposed. Automatic refill is disabled.</li>
      <li>The 1 GEN claim amount requires fee suitability verification before activation.</li>
    </ul></details>
  </section>
}
