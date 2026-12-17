'use client'

import { useState } from 'react'
import { FAUCET_PROVIDERS } from '@/lib/faucets/providers'

export default function FaucetDirectory() {
  const [network, setNetwork] = useState('all')
  const visible = FAUCET_PROVIDERS.filter(provider => provider.enabled && (network === 'all' || provider.blockchainId === network))
  return <section className="sy-stack" aria-labelledby="directory-heading">
    <h2 id="directory-heading">Choose a testing environment</h2>
    <div className="sy-field"><label htmlFor="faucet-network">Faucet network</label><select id="faucet-network" value={network} onChange={event => setNetwork(event.target.value)}><option value="all">All verified directory entries</option>{FAUCET_PROVIDERS.map(provider => <option key={provider.id} value={provider.blockchainId}>{provider.network}</option>)}</select></div>
    <p aria-live="polite">{visible.length} external provider entries. Source verification is separate from funding or claim success.</p>
    {visible.map(provider => <article className="sy-panel" key={provider.id}>
      <h3>{provider.name}</h3>
      <dl><dt>Network and asset</dt><dd>{provider.network} / {provider.asset}</dd><dt>Mode</dt><dd>External provider</dd><dt>Source verified</dt><dd>{provider.verifiedAt}</dd><dt>Documented amount</dt><dd>{provider.claimAmount ?? 'Not independently verified; check provider'}</dd><dt>Documented limits</dt><dd>{provider.cooldown ?? 'Not independently verified; check provider'}</dd></dl>
      <p>{provider.eligibility}</p>
      <p><a className="sy-button sy-button-primary" href={provider.url} target="_blank" rel="noreferrer">{provider.id === 'genlayer-foundation' ? 'Open official faucet' : `Open ${provider.network} provider`}</a></p>
      <a className="sy-text-link" href={provider.source} target="_blank" rel="noreferrer">Verify source and current conditions</a>
    </article>)}
  </section>
}
