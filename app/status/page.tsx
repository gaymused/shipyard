import Link from 'next/link'
import PublicFrame from '@/components/layout/PublicFrame'
import EnvironmentStatus from '@/components/registry/EnvironmentStatus'
import LiveCoverage from '@/components/registry/LiveCoverage'
import { createPageMetadata } from '@/lib/metadata/site'

export const metadata = createPageMetadata({ title: 'Environment status', description: 'Check configured GenLayer environments and the freshness of Shipyard registry records.', path: '/status' })

export default function StatusPage() {
  return <PublicFrame><article className="sy-prose">
    <h1>Environment status</h1>
    <p>Inspect configured consensus endpoints and current registry coverage.</p>
    <EnvironmentStatus />
    <h2>Blockchain RPC observations</h2>
    <p><Link href="/networks">Check a Mainnet or testnet blockchain snapshot and public balance</Link>.</p>
    <h2>External provider availability</h2>
    <p>External faucet funding is unmeasured. The <Link href="/faucet">faucet directory</Link> lists provider eligibility and links.</p>
    <dl>
      <dt>Bridge quotes</dt><dd>Unavailable. No route is qualified to return a Shipyard quote.</dd>
      <dt>Settlement monitoring</dt><dd>Unavailable. Shipyard has no active bridge transfer to monitor.</dd>
      <dt>Cross-chain messaging</dt><dd>Unavailable. Shipyard has no active message transport.</dd>
    </dl>
    <LiveCoverage />
  </article></PublicFrame>
}
