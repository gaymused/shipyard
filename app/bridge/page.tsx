import ProductMotion from '@/components/products/ProductMotion'
import Link from 'next/link'
import ProductFrame, { ProductCode, ProductSection } from '@/components/products/ProductFrame'
import BridgeExperience, { BridgeLifecycle } from '@/components/products/BridgeExperience'
import AmountInspector from '@/components/products/AmountInspector'
import { createPageMetadata } from '@/lib/metadata/site'

export const metadata = createPageMetadata({
  title: 'Shipyard Bridge',
  description: 'Inspect exact transfer amounts, route eligibility and settlement requirements.',
  path: '/bridge',
})

export default function BridgePage() {
  return <ProductFrame product="Bridge">
    <section className="px-hero px-bridge-hero">
      <div>
        <p className="px-kicker">Shipyard Bridge</p>
        <h1>Inspect a transfer<br />before it moves.</h1>
        <p className="px-lead">Choose a network pair, check the exact amount and follow the evidence from route review to destination settlement.</p>
        <div className="px-actions"><a className="px-button" href="#transfer-workbench">Inspect a transfer</a><a className="px-button px-button-secondary" href="#bridge-developers">Developer guide</a></div>
        <p className="px-note">Bridge execution is gated until routes and destination verification are qualified.</p>
      </div>
      <div id="transfer-workbench"><BridgeExperience /></div>
    </section>
    <ProductSection kicker="Transfer lifecycle" title="Follow the transfer through settlement.">
      <div className="px-split px-bridge-lifecycle"><ProductMotion diagram="settlement" /><BridgeLifecycle /></div>
      <div className="px-split px-bridge-story">
        <div><h3>Completion needs evidence from both sides.</h3><p className="px-note">The settlement reducer tracks evidence supplied by verifiers. Each verifier must authenticate its evidence against the original route.</p><Link href="/guardian" className="px-button px-button-secondary">Explore Guardian</Link></div>
        <ol className="px-list">
          <li><span>01</span><div><h3>Bind the route</h3><p>Review the source and destination identities, asset mapping, recipient, exact amount and provider version together.</p></div></li>
          <li><span>02</span><div><h3>Verify the source</h3><p>Track transaction inclusion, protocol finality and the original message identity separately.</p></div></li>
          <li><span>03</span><div><h3>Verify the destination</h3><p>Match independent destination evidence to the original recipient and asset. Preserve pending or unknown states when evidence is incomplete.</p></div></li>
          <li><span>04</span><div><h3>Recover with the original hash</h3><p>Retain the provider and transaction identity. Follow the original recovery procedure. Verified reorg evidence can invalidate settlement.</p></div></li>
        </ol>
      </div>
    </ProductSection>
    <ProductSection kicker="Amount review" title="Inspect exact base units.">
      <div className="px-split"><div><h3>Small fractions. Exact integers.</h3><p className="px-lead">Convert decimal inputs without floating-point rounding. The route must independently qualify asset precision.</p></div><AmountInspector /></div>
    </ProductSection>
    <ProductSection kicker="Developer integration" title="Check availability before requesting a quote." id="bridge-developers">
      <div className="px-split">
        <ProductCode title="capabilities.ts">{`import { createShipyardClient } from './packages/sdk/dist/index.js'

const client = createShipyardClient({
  baseUrl: 'http://localhost:3002'
})
const availability = await client.products()
console.log(availability.routes)`}</ProductCode>
        <div><h3>Read-only discovery</h3><p className="px-lead">Inspect the route inventory and product capabilities using the unpublished SDK in your local checkout.</p><div className="px-actions"><Link href="/sdk" className="px-button px-button-secondary">SDK documentation</Link><a href="https://docs.genlayer.com" className="px-button px-button-secondary">GenLayer docs</a></div></div>
      </div>
    </ProductSection>
  </ProductFrame>
}
