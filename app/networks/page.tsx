import PublicFrame from '@/components/layout/PublicFrame'
import NetworksDirectory from '@/components/networks/NetworksDirectory'
import { getPublicNetworkCatalog } from '@/lib/genlayer/networks'
import { createPageMetadata } from '@/lib/metadata/site'

export const metadata = createPageMetadata({ title: 'Networks', description: 'Inspect GenLayer blockchains, consensus deployments, and read-only balance observations without connecting a wallet.', path: '/networks' })

export default function NetworksPage() {
  return <PublicFrame><article className="sy-prose">
    <p className="sy-eyebrow">Products / Networks</p>
    <h1>Know your environment.</h1>
    <p>Compare blockchain identity and consensus deployments. Check connectivity or look up a public GEN balance without connecting a wallet.</p>
    <NetworksDirectory catalog={getPublicNetworkCatalog()} />
  </article></PublicFrame>
}
