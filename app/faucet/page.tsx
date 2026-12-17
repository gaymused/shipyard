import Link from 'next/link'
import PublicFrame from '@/components/layout/PublicFrame'
import { createPageMetadata } from '@/lib/metadata/site'

export const metadata = createPageMetadata({ title: 'Testnet faucet directory', description: 'Find the official GenLayer testnet GEN faucet. External provider only; Shipyard does not execute claims.', path: '/faucet' })

export default function FaucetPage() {
  return <PublicFrame><article className="sy-prose">
    <p className="sy-eyebrow">Products / Faucet directory</p>
    <h1>Find test GEN.</h1>
    <p>This directory links to an external provider. Shipyard does not distribute tokens, execute claims, reserve allocations, or bypass provider eligibility. No wallet connection is needed to read this page.</p>
    <section className="sy-panel" aria-labelledby="provider-heading">
      <h2 id="provider-heading">Official GenLayer testnet faucet</h2>
      <dl><dt>Asset and environment</dt><dd>GEN, GenLayer testnet chain ID 4221</dd><dt>Mode</dt><dd>External provider</dd><dt>Source verification date</dt><dd>16 December 2026</dd></dl>
      <p>Clarke and Bradbury share this blockchain and native GEN balance. Claiming for one does not create a second balance for the other.</p>
      <p>The Foundation repository documents a 100 GEN claim, GitHub and wallet cooldowns of seven days, IP limits, CAPTCHA and balance eligibility checks. Provider settings, funding and availability can change. Confirm current conditions on the official website.</p>
      <p><a className="sy-button sy-button-primary" href="https://testnet-faucet.genlayer.foundation" target="_blank" rel="noreferrer">Open official faucet</a></p>
      <p><a href="https://github.com/genlayer-foundation/testnet-faucet" target="_blank" rel="noreferrer">Official source and eligibility documentation</a></p>
    </section>
    <h2>Availability and scope</h2>
    <p>The provider documentation was verified; successful claims and current funding were not tested here. No managed Shipyard faucet or third-party claim API is enabled. Other testnet providers will appear only after independent source verification.</p>
    <p>Testnet GEN is for testing. This faucet does not supply mainnet assets.</p>
    <Link className="sy-text-link" href="/networks">Inspect network identity and public balances</Link>
  </article></PublicFrame>
}
