import Link from 'next/link'
import FaucetDirectory from '@/components/faucets/FaucetDirectory'
import PublicFrame from '@/components/layout/PublicFrame'
import { createPageMetadata } from '@/lib/metadata/site'

export const metadata = createPageMetadata({ title: 'Testnet faucet directory', description: 'Find verified external faucet providers for GenLayer and other development networks. Shipyard does not execute claims.', path: '/faucet' })

export default function FaucetPage() {
  return <PublicFrame><article className="sy-prose">
    <p className="sy-eyebrow">Products / Faucet directory</p>
    <h1>Find test tokens.</h1>
    <p>This directory links to external providers. Shipyard does not distribute tokens, execute claims, reserve allocations, or bypass provider eligibility. No wallet connection is needed to read this page.</p>
    <FaucetDirectory />
    <h2>Availability and scope</h2>
    <p>The provider documentation was verified; successful claims and current funding were not tested here. No managed Shipyard faucet or third-party claim API is enabled. Documented amounts and limits may change; the external provider makes the eligibility decision.</p>
    <p>These assets are for testing. This directory supplies no mainnet assets.</p>
    <Link className="sy-text-link" href="/networks">Inspect network identity and public balances</Link>
  </article></PublicFrame>
}
