'use client'

import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { formatUnits, isAddress } from 'viem'
import { Badge, Button, Field, Notice } from '@/components/ui/Foundation'
import type { getPublicNetworkCatalog } from '@/lib/genlayer/networks'

class ReadFailure extends Error {}

type Catalog = ReturnType<typeof getPublicNetworkCatalog>
type Observation = { blockchainId: string; chainId: number; blockNumber: string; blockHash: string; checkedAt: string; expiresAt: string; balanceBaseUnits?: string; address?: string; independentlyVerified: false; executionEnabled: false }

export default function NetworksDirectory({ catalog }: { catalog: Catalog }) {
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState('all')
  const visible = catalog.blockchains.filter(item => (kind === 'all' || item.environment === kind) && `${item.name} ${item.chainId} ${catalog.deployments.filter(deployment => deployment.blockchainId === item.id).map(deployment => deployment.name).join(' ')}`.toLowerCase().includes(search.toLowerCase()))
  const deployments = catalog.deployments.filter(item => `${item.name} ${item.chainId} ${item.status}`.toLowerCase().includes(search.toLowerCase()) && (kind === 'all' || kind === 'testnet'))
  const [selected, select] = useState<string>(catalog.blockchains[0].id)
  const [address, setAddress] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<Observation | null>(null)
  const request = useRef<AbortController | null>(null)
  const chain = catalog.blockchains.find(item => item.id === selected)!
  useEffect(() => () => request.current?.abort(), [])
  function clear() {
    request.current?.abort()
    setBusy(false)
    setResult(null)
    setError('')
  }
  async function check() {
    clear()
    const account = address.trim()
    if (account && !isAddress(account)) { setError('Enter a valid EVM address or leave it blank for connectivity only.'); return }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    try {
      const query = new URLSearchParams({ blockchain: selected })
      if (account) query.set('address', account)
      const response = await fetch(`/api/networks/read?${query}`, { signal: controller.signal, cache: 'no-store' })
      const body = await response.json()
      if (!response.ok) throw new ReadFailure(response.status === 429 ? 'Read quota reached. Retry later.' : 'Read service is unavailable. No balance or connectivity result was established.')
      const checked = Date.parse(body.checkedAt), expires = Date.parse(body.expiresAt), now = Date.now()
      if (body.executionEnabled !== false || body.independentlyVerified !== false || !/^0x[0-9a-f]{64}$/i.test(body.blockHash) || expires <= now || checked > now + 5000 || expires <= checked || expires - checked > 30000 || body.blockchainId !== selected || body.chainId !== chain.chainId || body.status !== 'observed' || !/^\d+$/.test(body.blockNumber) || !Number.isFinite(Date.parse(body.checkedAt)) || !Number.isFinite(Date.parse(body.expiresAt)) ||
        (account && (body.address?.toLowerCase() !== account.toLowerCase() || !/^\d+$/.test(body.balanceBaseUnits)))) throw new ReadFailure('Read evidence did not match this request.')
      if (!controller.signal.aborted) setResult(body)
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof ReadFailure ? cause.message : 'Read service is unavailable.')
    } finally { if (!controller.signal.aborted) setBusy(false) }
  }
  return <div className="px-discovery">
    <div className="px-directory-toolbar"><label>Search networks<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by name or chain ID" /></label><label>Environment<select value={kind} onChange={event => setKind(event.target.value)}><option value="all">All environments</option>{Array.from(new Set(catalog.blockchains.map(item => item.environment))).map(value => <option key={value} value={value}>{value}</option>)}</select></label></div>
    <div className="px-network-index" aria-label="Network directory">{visible.map(item => <button type="button" key={item.id} aria-pressed={selected === item.id} onClick={() => { clear(); select(item.id) }}><span className="px-network-icon" aria-hidden="true"><Image src="/brand/genlayer/GenLayer_Mark_White.svg" alt="" width={32} height={31} /></span><span><strong>{item.name}</strong><small>{item.environment} · Chain {item.chainId}</small></span><span aria-hidden="true">↗</span></button>)}{visible.length === 0 && <p>No networks match this search.</p>}</div>
    <div className="px-observation-layout"><div className="px-observation-note"><span className="px-kicker">Inspect the actual boundary</span><h2>One chain.<br />Distinct consensus.</h2><p>Clarke and Bradbury share chain 4221 and native GEN balances. Contract state and consensus deployment identities remain separate.</p><figure className="px-consensus-art">
      <div className="px-consensus-art-names" aria-hidden="true"><span>Clarke</span><span>Bradbury</span></div>
      <Image src="/products/consensus-layers.webp" alt="Conceptual illustration of two independent consensus modules connected to the same layered blockchain ledger." width={1122} height={1402} sizes="(max-width: 767px) 90vw, 440px" unoptimized />
      <figcaption><span>Shared GenLayer testnet ledger</span><strong>Chain 4221</strong></figcaption>
    </figure><p>Connectivity is an observation. It never grants permission to sign.</p></div><div className="px-read-console">
    <Notice title="Read observations only">This product prepares no transactions, approvals, transfers, or signatures. A reachable blockchain RPC does not establish Intelligent Contract availability. Independent Mainnet genesis corroboration remains pending.</Notice>
    <form className="sy-panel sy-stack" aria-labelledby="blockchain-heading" onSubmit={event => { event.preventDefault(); if (!busy) void check() }}>
      <h2 id="blockchain-heading">Blockchains and balances</h2>
      <div className="sy-field"><label htmlFor="read-blockchain">Blockchain</label><select id="read-blockchain" value={selected} onChange={event => { clear(); select(event.target.value) }}>{catalog.blockchains.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
      <Badge>{chain.environment} / execution disabled</Badge>
      <dl><dt>Wallet chain ID</dt><dd>{chain.chainId}</dd><dt>Native asset</dt><dd>{chain.nativeCurrency.symbol} / {chain.nativeCurrency.decimals} decimals</dd><dt>Expected genesis hash</dt><dd className="sy-break">{chain.genesisHash}</dd><dt>Genesis provenance</dt><dd>{chain.genesisProvenance}</dd><dt>Configuration evidence date</dt><dd>{chain.evidenceDate}</dd></dl>
      <p>{chain.limitations}</p>
      {chain.settlementCheckpoint && (
        <p><a className="sy-text-link" href={chain.settlementCheckpoint.confirmationUrl} target="_blank" rel="noreferrer">
          View {chain.environment === 'mainnet' ? 'Ethereum' : 'Ethereum Sepolia'} settlement confirmation
        </a>. Checkpoint corroborated <time dateTime={chain.settlementCheckpoint.verifiedAt}>{chain.settlementCheckpoint.verifiedAt}</time>.</p>
      )}
      <div className="sy-inline-actions"><a className="sy-text-link" href={chain.source} target="_blank" rel="noreferrer">Official reference</a><a className="sy-text-link" href={chain.explorerUrl} target="_blank" rel="noreferrer">Blockchain explorer</a></div>
      {chain.walletMetadata && <details>
        <summary>View Mainnet wallet configuration</summary>
        <p>Reference values for manual wallet setup. Shipyard leaves the wallet disconnected and Mainnet execution disabled.</p>
        <pre className="sy-code-sample">{JSON.stringify(chain.walletMetadata, null, 2)}</pre>
      </details>}
      <Field label="Public account address (optional)" value={address} onChange={event => { clear(); setAddress(event.target.value) }} placeholder="0x..." maxLength={42} hint="Sent to Shipyard and the configured blockchain RPC for this lookup. No wallet connection is needed." />
      <Button type="submit" disabled={busy}>{busy ? 'Checking...' : 'Check connectivity and balance'}</Button>
      <div aria-live="polite" aria-busy={busy}>
        {error && <Notice title="Read unavailable" error>{error}</Notice>}
        {result && <div className="sy-stack"><h3>Last requested observation</h3><p>Block {result.blockNumber}. Observed {result.checkedAt}. Freshness window ends {result.expiresAt}. This is a snapshot, not a live subscription or an independent node comparison.</p>{result.balanceBaseUnits !== undefined && <p className="sy-break">Balance for {result.address}: {formatUnits(BigInt(result.balanceBaseUnits), chain.nativeCurrency.decimals)} {chain.nativeCurrency.symbol} ({result.balanceBaseUnits} base units).</p>}</div>}
      </div>
    </form>
    </div></div><section aria-labelledby="deployment-heading" className="px-deployments"><h2 id="deployment-heading">Consensus deployments</h2><p>Clarke and Bradbury use the same testnet blockchain and account balance. Their consensus managers and contract state are separate. These entries do not qualify new product execution.</p>{deployments.length === 0 && <p role="status">No consensus deployments match these filters.</p>}{deployments.map(item => <article key={item.id} className="px-deployment-entry"><h3>{item.name}</h3><Badge>{item.status}</Badge><p>{item.description}</p><dl><dt>Wallet chain ID</dt><dd>{item.chainId}</dd><dt>Deployment identity</dt><dd className="sy-break">{item.deploymentId}</dd>{item.addressManager && <><dt>AddressManager</dt><dd className="sy-break">{item.addressManager}</dd></>}<dt>Intelligent Contract reads</dt><dd>{item.intelligentContractReads}</dd><dt>Product execution</dt><dd>Disabled</dd></dl>{item.resetsExpected && <p>Resets are expected. Previously observed state may disappear.</p>}</article>)}</section>
  </div>
}
