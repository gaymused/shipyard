import Link from 'next/link'
import PublicFrame from '@/components/layout/PublicFrame'
import { createPageMetadata } from '@/lib/metadata/site'
import AmountInspector from '@/components/products/AmountInspector'

export const metadata = createPageMetadata({ title: 'Bridge readiness', description: 'Bridge readiness: current local capabilities, practical read-only tools and execution limitations.', path: '/bridge' })

export default function ProductPage() {
  return <PublicFrame><article className="sy-prose"><p className="sy-eyebrow">Products / Bridge readiness</p><h1>Prepare amounts. Verify settlement.</h1><p>Bridge execution is unavailable. There are no qualified token mappings, executable quotes, live adapters or destination proof verifiers in this product. It holds no assets and creates no approvals.</p><AmountInspector /><h2>How to assess an existing transfer</h2><ol><li>Retain the original provider, route version, source transaction and destination message identity.</li><li>Check source inclusion and required finality against the original protocol.</li><li>Obtain independent evidence for the same destination, recipient and asset.</li><li>Follow only the original provider&apos;s verified recovery procedure.</li></ol><p>The local settlement reducer separates pending, source-confirmed and destination-verified states, rejects changed route identity, and can invalidate state after a supplied independently verified reorg. It does not obtain or authenticate those proofs. A source hash alone never establishes completion.</p><p><Link href="/testnet">Review testnet readiness and release limits</Link></p></article></PublicFrame>
}
