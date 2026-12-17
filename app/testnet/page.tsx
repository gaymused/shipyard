import Link from 'next/link'
import PublicFrame from '@/components/layout/PublicFrame'
import { getPublicNetworkCatalog } from '@/lib/genlayer/networks'
import { createPageMetadata } from '@/lib/metadata/site'

export const metadata = createPageMetadata({
  title: 'Testnet readiness',
  description: 'Check which Shipyard testnet workflows are available and how to report an issue.',
  path: '/testnet'
})

export default function TestnetPage() {
  const { deployments } = getPublicNetworkCatalog()
  return (
    <PublicFrame>
      <article className="sy-prose">
        <h1>Testnet readiness</h1>
        <p>The public beta is awaiting release qualification. Use the read-only tools below to identify your network and find test assets.</p>
        <ul>
          <li><Link href="/networks">Inspect network identity and public balances</Link></li>
          <li><Link href="/faucet">Find an external test-token provider</Link></li>
        </ul>
        <h2>GenLayer environments</h2>
        <ul>
          {deployments.map(environment => (
            <li key={environment.id}>
              <strong>{environment.name}</strong>. Chain ID {environment.chainId}. {environment.description}
            </li>
          ))}
        </ul>
        <p>Clarke and Bradbury have separate consensus deployments and share the same testnet GEN balance. Signing on those deployments is gated pending qualification. Mainnet supports read observations only.</p>
        <h2>Release limits</h2>
        <p>Managed faucet claims, bridge transfers and cross-chain delivery are unavailable through this beta. Local tests and scoped peer reviews have been conducted. A professional audit is outstanding.</p>
        <h2>Report an issue</h2>
        <ul>
          <li><a href="https://github.com/gaymused/shipyard/issues">Report a public product issue</a></li>
          <li><a href="https://github.com/gaymused/shipyard/security/advisories/new">Report a security vulnerability privately</a></li>
        </ul>
      </article>
    </PublicFrame>
  )
}
