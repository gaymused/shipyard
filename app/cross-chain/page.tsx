import Link from 'next/link'
import PublicFrame from '@/components/layout/PublicFrame'
import { createPageMetadata } from '@/lib/metadata/site'
import PayloadInspector from '@/components/products/PayloadInspector'

export const metadata = createPageMetadata({ title: 'Cross-chain message inspection', description: 'Cross-chain message inspection: current local capabilities, practical read-only tools and execution limitations.', path: '/cross-chain' })

export default function ProductPage() {
  return <PublicFrame><article className="sy-prose"><p className="sy-eyebrow">Products / Cross-chain message inspection</p><h1>Inspect payloads before transport.</h1><p>Authenticated cross-chain delivery is unavailable. The local receiver groundwork binds source and destination deployments, checks bounded messages and requires a trusted protocol authenticator plus durable atomic replay protection. No transport, inbox deployment or relay is enabled here.</p><PayloadInspector /><h2>Required message evidence</h2><ul><li>Protocol version, source chain and consensus deployment, and sending contract.</li><li>Destination chain, deployment and receiving contract.</li><li>Nonce, payload hash, expiry and protocol-specific authenticated proof.</li></ul><p>The internal envelope is not a transport wire format. A payload hash or relay signature alone does not establish consensus, authorization or settlement. Receiver admission stores a bounded record; it does not execute arbitrary calls, financial callbacks or retries.</p><p><Link href="/testnet">Review testnet readiness and release limits</Link></p></article></PublicFrame>
}
