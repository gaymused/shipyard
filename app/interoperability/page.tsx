import Link from 'next/link'
import PublicFrame from '@/components/layout/PublicFrame'
import { createPageMetadata } from '@/lib/metadata/site'
import { QUALIFIED_EXECUTION_ROUTES } from '@/lib/guardian/policy'
import RouteLookup from '@/components/products/RouteLookup'

export const metadata = createPageMetadata({ title: 'Interoperability route inventory', description: 'Interoperability route inventory: current local capabilities, practical read-only tools and execution limitations.', path: '/interoperability' })

export default function ProductPage() {
  return <PublicFrame><article className="sy-prose"><p className="sy-eyebrow">Products / Interoperability route inventory</p><h1>Check the route before the quote.</h1><p>The local orchestrator verifies adapter proposals against Guardian before ranking, binds them to their original request and rechecks emergency policy and expiry after providers settle. No qualified live adapters or executable routes are configured.</p><RouteLookup routes={QUALIFIED_EXECUTION_ROUTES.map(route => ({ id: route.id, source: route.source.chainId, destination: route.destination.chainId }))} /><h2>Ranking requirements</h2><p>Lowest-cost comparison requires the same exact chain and fee asset identity. Fastest comparison requires a delivery estimate for every candidate. Missing comparison evidence preserves stable ordering; it never produces an invented numerical security score.</p><p>Custom RPC settings cannot create solver liquidity. A provider outage does not authorize switching a pending transfer to another provider. This page does not supply quotes, prepare transactions or monitor live settlement.</p><p><Link href="/testnet">Review testnet readiness and release limits</Link></p></article></PublicFrame>
}
