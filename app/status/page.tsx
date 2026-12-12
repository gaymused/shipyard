import PublicFrame from '@/components/layout/PublicFrame'
import EnvironmentStatus from '@/components/registry/EnvironmentStatus'
import LiveCoverage from '@/components/registry/LiveCoverage'
import { createPageMetadata } from '@/lib/metadata/site'

export const metadata = createPageMetadata({ title: 'Environment status', description: 'Check configured GenLayer environments and the freshness of Shipyard registry records.', path: '/status' })

export default function StatusPage() {
  return <PublicFrame><article className="sy-prose"><p className="sy-eyebrow">Status</p><h1>Check before you act.</h1><p>Inspect the current connection to configured environments and the latest registry coverage. No wallet connection or signature is needed.</p><EnvironmentStatus /><LiveCoverage /></article></PublicFrame>
}
