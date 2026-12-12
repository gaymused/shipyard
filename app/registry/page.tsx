import type { Metadata } from 'next'
import { Suspense } from 'react'
import RegistryClient from '@/components/registry/RegistryClient'
import { createPageMetadata } from '@/lib/metadata/site'

export const metadata: Metadata = createPageMetadata({
  title: 'Discover',
  description:
    'Browse confirmed deployment records in Shipyard, inspect public contract methods, and review actions before signing.',
  path: '/registry',
})

export default function RegistryPage() {
  return (
    <>
      <Suspense fallback={null}>
        <RegistryClient />
      </Suspense>
    </>
  )
}
