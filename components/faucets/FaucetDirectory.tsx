'use client'

import { useState } from 'react'
import Image from 'next/image'
import { FAUCET_PROVIDERS } from '@/lib/faucets/providers'
import { filterFaucets, groupFaucets } from '@/lib/faucets/directory'
import { NETWORK_MARKS } from '@/lib/products/network-marks'

export default function FaucetDirectory() {
  const [network, setNetwork] = useState('all')
  const [asset, setAsset] = useState('all')
  const [search, setSearch] = useState('')
  const visible = filterFaucets(FAUCET_PROVIDERS, { network, asset, search })
  const groups = groupFaucets(visible)

  return <section className="px-faucet-directory" aria-labelledby="directory-heading">
    <div className="px-section-head">
      <div><p className="px-kicker">The test asset directory</p><h2 id="directory-heading">Find your starting point.</h2></div>
      <p>Real provider references. Clear conditions.<br />No wallet connection required.</p>
    </div>
    <div className="px-directory-toolbar">
      <label>Search faucets<input type="search" placeholder="Network, asset or provider" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <label htmlFor="faucet-network">Faucet network<select id="faucet-network" value={network} onChange={event => setNetwork(event.target.value)}><option value="all">All networks</option>{FAUCET_PROVIDERS.map(provider => <option key={provider.id} value={provider.blockchainId}>{provider.network}</option>)}</select></label>
      <label>Token<select value={asset} onChange={event => setAsset(event.target.value)}><option value="all">All test assets</option>{Array.from(new Set(FAUCET_PROVIDERS.map(provider => provider.asset))).map(value => <option key={value} value={value}>{value}</option>)}</select></label>
    </div>
    <p className="px-directory-count" aria-live="polite">{groups.length} external provider entries across {visible.length} network listings. Source verification is separate from funding or claim success.</p>
    <div className="px-faucet-list">
      {groups.map(group => {
        const provider = group[0]
        const multiNetwork = group.length > 1
        return <article className="px-faucet-entry" key={provider.id}>
          <div className="px-faucet-identity">
            {!multiNetwork && NETWORK_MARKS[provider.blockchainId] && <span className="px-faucet-mark" aria-hidden="true"><Image src={NETWORK_MARKS[provider.blockchainId]} alt="" width={30} height={30} unoptimized /></span>}
            <div>
              <p className="px-kicker">{multiNetwork ? 'Multiple test networks' : provider.network}</p>
              <h3>{provider.name}</h3>
              <span className="px-provider-mode">External provider · {provider.asset}</span>
              {multiNetwork && <ul className="px-faucet-networks" aria-label="Supported network listings">
                {group.map(item => <li key={item.id}>{NETWORK_MARKS[item.blockchainId] && <Image src={NETWORK_MARKS[item.blockchainId]} alt="" width={20} height={20} unoptimized />}<span>{item.network}</span></li>)}
              </ul>}
            </div>
          </div>
          <div className="px-faucet-terms">
            <strong>{provider.claimAmount ?? 'Allocation set by provider'}</strong>
            <p>{provider.cooldown ?? 'Check provider for current limits'}</p>
            <details>
              <summary>Eligibility and source evidence</summary>
              {group.map(item => <div key={item.id} className="px-faucet-eligibility">
                {multiNetwork && <strong>{item.network}</strong>}
                <p>{item.eligibility}</p>
                <p>Source verified {item.verifiedAt}. Documented conditions can change.</p>
              </div>)}
              <a href={provider.source} target="_blank" rel="noreferrer">Verify source and current conditions ↗</a>
            </details>
          </div>
          <a className="px-provider-link" href={provider.url} target="_blank" rel="noreferrer">{provider.id === 'genlayer-foundation' ? 'Open official faucet' : multiNetwork ? 'Open provider portal' : `Open ${provider.network} provider`} <span aria-hidden="true">↗</span></a>
        </article>
      })}
    </div>
    {visible.length === 0 && <p className="px-empty">No providers match these filters. Try a different network or asset.</p>}
    <div className="px-directory-footnote"><span aria-hidden="true">↳</span><p>Shipyard does not distribute tokens, reserve allocations or execute claims. Provider checks and restrictions apply. Test assets have no mainnet utility.</p></div>
  </section>
}
