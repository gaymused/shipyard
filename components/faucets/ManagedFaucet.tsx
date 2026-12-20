'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { FAUCET_PUBLIC_DEFAULTS, type PublicFaucetPolicy } from '@/lib/faucets/public-policy'
import './managed.css'

const FaucetOwnership = dynamic(() => import('./FaucetOwnership'), { ssr: false, loading: () => <p role="status">Loading wallet verification…</p> })

type Distribution = { policy: PublicFaucetPolicy; wholeClaimCapacity: number; dailyAmountRemainingBaseUnits: string; requiredBeforeNextFeeBaseUnits: string; totalBaseUnits: string; recipients: number; daily: { day: number; amountBaseUnits: string }[];
  recent: { transactionHash: string; amount: string; finalizedAt: number }[] }
type Observation = { treasury: string | null; balance: null | { balanceBaseUnits: string; checkedAt: string }; distribution: Distribution | null }
const gen = (amount: string) => {
  const value = BigInt(amount)
  return `${value / 10n ** 18n}.${(value % 10n ** 18n).toString().padStart(18, '0').replace(/0+$/, '') || '0'}`
}

export default function ManagedFaucet() {
  const [observation, setObservation] = useState<Observation | null>(null)
  const [loading, setLoading] = useState(false)
  const [ownershipOpen, setOwnershipOpen] = useState(false)
  const [authMessage, setAuthMessage] = useState('')
  const [clock, setClock] = useState<number | null>(null)
  useEffect(() => {
    const tick = () => setClock(Date.now())
    tick()
    const timer = window.setInterval(tick, 60000)
    return () => window.clearInterval(timer)
  }, [])
  const [history, setHistory] = useState<{ pending: boolean; nextEligibleAt: number | null; claims: { id: string; amount: string; status: string; transactionHash?: string }[] } | null>(null)
  async function signIn() {
    try {
      const response = await fetch('/api/faucet/auth/start', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000) })
      const result = await response.json()
      const url = new URL(result.url)
      if (!response.ok || url.origin !== 'https://github.com' || url.pathname !== '/login/oauth/authorize') throw new Error()
      window.location.assign(url.href)
    } catch { setAuthMessage('GitHub sign-in is unavailable until the faucet authentication service is configured.') }
  }
  async function loadHistory() {
    try {
      const response = await fetch('/api/faucet/history', { cache: 'no-store', signal: AbortSignal.timeout(12000) })
      const result = await response.json()
      if (!response.ok || !Array.isArray(result.claims) || typeof result.pending !== 'boolean') throw new Error()
      setHistory(result)
    } catch { setAuthMessage('Sign in with GitHub and verify your wallet to view claim history. The hosted journal must also be available.') }
  }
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
  const distribution = observation?.distribution
  const policy = distribution?.policy ?? FAUCET_PUBLIC_DEFAULTS
  const weekly = distribution?.daily.reduce((sum, row) => sum + BigInt(row.amountBaseUnits), 0n)
  const maximum = distribution?.daily.reduce((max, row) => BigInt(row.amountBaseUnits) > max ? BigInt(row.amountBaseUnits) : max, 1n) ?? 1n
  const remainingMinutes = history?.nextEligibleAt && clock ? Math.max(0, Math.ceil((history.nextEligibleAt - clock) / 60000)) : 0
  const formattedBalance = balance && /^(0|[1-9][0-9]*)$/.test(balance.balanceBaseUnits)
    ? `${BigInt(balance.balanceBaseUnits) / 10n ** 18n}.${(BigInt(balance.balanceBaseUnits) % 10n ** 18n).toString().padStart(18, '0')}` : null
  return <section className="px-section sy-managed-faucet" aria-labelledby="managed-faucet-title">
    <div className="sy-faucet-intro"><div><p className="px-kicker">Shipyard managed faucet</p>
      <h2 id="managed-faucet-title">Test GEN.<br />A shared starting point.</h2>
      <p>One GenLayer testnet treasury supports Clarke and Bradbury on chain 4221. Public claims are awaiting operational qualification.</p></div>
      <div className="sy-claim-panel"><p className="px-kicker">Proposed public claim policy</p><strong>{BigInt(policy.amountBaseUnits) / 10n ** 18n} GEN</strong><p>One transaction every rolling {policy.cooldownMs / 3600000} hours per verified GitHub account and receiving wallet.</p>
        <button className="px-button" disabled>Public claims unavailable</button>
        <p>GitHub OAuth, a verified wallet and Turnstile are required before claims can open.</p></div></div>
    <dl className="sy-faucet-metrics">
      <div><dt>Treasury balance</dt><dd>{loading ? 'Checking…' : formattedBalance ? `${formattedBalance} GEN` : 'Unavailable'}</dd><small>{balance ? `Observed ${new Date(balance.checkedAt).toLocaleString()}` : 'A public treasury has not been qualified.'}</small></div>
      <div><dt>Total finalized distribution</dt><dd>{distribution ? `${gen(distribution.totalBaseUnits)} GEN` : 'Unavailable'}</dd><small>Published after a public distribution journal is qualified.</small></div>
      <div><dt>Unique recipient wallets</dt><dd>{distribution?.recipients ?? 'Unavailable'}</dd><small>Counts use finalized payouts.</small></div>
      <div><dt>Daily claim capacity</dt><dd>{distribution ? `${distribution.wholeClaimCapacity} whole claims within quotas; payouts paused` : 'Claims paused'}</dd><small>Configured maximum {policy.dailyClaims} claims and {BigInt(policy.dailyAmountBaseUnits) / 10n ** 18n} GEN per day.</small></div>
    </dl>
    <div className="sy-faucet-history"><div><h3>Distribution history</h3><p>{distribution ? `Seven-day finalized total: ${gen(weekly!.toString())} GEN. Daily bars use UTC settlement dates.` : 'Daily and weekly charts require a qualified public payout journal. No public history is currently available.'}</p>
      {distribution ? <><div className="sy-faucet-chart" aria-label="Daily finalized GEN distribution">{distribution.daily.map(row => <div key={row.day}><div className="sy-faucet-bar-track"><span style={{ height: `${Number(BigInt(row.amountBaseUnits) * 10000n / maximum) / 100}%` }} /></div><small>{new Date(row.day * 86400000).toISOString().slice(5, 10)}</small><strong>{gen(row.amountBaseUnits)}</strong></div>)}</div><table><caption>Finalized distribution over the last seven UTC days</caption><thead><tr><th>Day</th><th>GEN</th></tr></thead>
        <tbody>{distribution.daily.map(row => <tr key={row.day}><td>{new Date(row.day * 86400000).toISOString().slice(0, 10)}</td><td>{gen(row.amountBaseUnits)}</td></tr>)}</tbody></table>
        <h3>Recent finalized payouts</h3><ul>{distribution.recent.map(row => <li key={row.transactionHash}><a href={`https://scan.testnet-chain.genlayer.com/tx/${row.transactionHash}`} target="_blank" rel="noreferrer">{gen(row.amount)} GEN · {new Date(row.finalizedAt).toLocaleString()}</a></li>)}</ul></> :
        <div className="sy-faucet-chart-empty" role="status">Awaiting a qualified public journal</div>}</div>
      <div><h3>Your claims</h3><p>GitHub sign-in and a verified receiving wallet are required for your history.</p>
        <button className="px-button" type="button" onClick={() => void signIn()}>Sign in with GitHub</button>
        <button className="px-button" type="button" onClick={() => void loadHistory()}>Load my history</button>
        <button className="px-button" type="button" aria-expanded={ownershipOpen} onClick={() => setOwnershipOpen(value => !value)}>{ownershipOpen ? 'Close wallet verification' : 'Verify receiving wallet'}</button>
        {ownershipOpen && <FaucetOwnership />}
        <p role="status">{authMessage}</p>
        <dl><dt>Next eligible claim</dt><dd>{history ? history.pending ? 'Pending settlement' : history.nextEligibleAt ? remainingMinutes > 0 ? `${Math.floor(remainingMinutes / 1440)}d ${Math.floor(remainingMinutes % 1440 / 60)}h ${remainingMinutes % 60}m remaining` : 'Cooldown elapsed; eligibility checks still apply' : 'Available after eligibility verification' : 'Authentication required'}</dd><dt>Personal claim history</dt><dd>{history ? `${history.claims.length} claims` : 'Unavailable'}</dd><dt>Network</dt><dd>GenLayer Chain Testnet · 4221</dd><dt>Treasury health</dt><dd>{balance ? distribution && BigInt(balance.balanceBaseUnits) < BigInt(distribution.requiredBeforeNextFeeBaseUnits) ? 'Low balance: full payout, reserve and outstanding obligations are not covered' : 'Balance observed; fee and payout gates still required' : 'Unavailable'}</dd></dl>
        {history && <ul>{history.claims.map(claim => <li key={claim.id}>{gen(claim.amount)} GEN · {claim.status}{claim.transactionHash && <a href={`https://scan.testnet-chain.genlayer.com/tx/${claim.transactionHash}`} target="_blank" rel="noreferrer"> View transaction</a>}</li>)}</ul>}
      </div></div>
    <details><summary>Proposed distribution and eligibility limits</summary><ul>
      <li>GitHub accounts must be at least 30 days old. Stable account identifiers are used for cooldowns.</li>
      <li>Account and wallet cooldowns each last a rolling {policy.cooldownMs / 3600000} hours. Switching either does not reset the other.</li>
      <li>Global quotas are separate from each entitlement: {policy.dailyClaims} claims and {BigInt(policy.dailyAmountBaseUnits) / 10n ** 18n} GEN per day, and {BigInt(policy.weeklyAmountBaseUnits) / 10n ** 18n} GEN per rolling week. The amount quota can limit claims before the count quota.</li>
      <li>A {BigInt(policy.reserveBaseUnits) / 10n ** 18n} GEN treasury reserve is retained after payouts. Funding must also cover a full {BigInt(policy.amountBaseUnits) / 10n ** 18n} GEN payout, its maximum fee and every outstanding reservation. Automatic refill is disabled.</li>
      <li>The complete {BigInt(policy.amountBaseUnits) / 10n ** 18n} GEN entitlement is paid in one transaction. It is never split into smaller claims. Fee suitability and hosted qualification are required before activation.</li>
    </ul></details>
  </section>
}
