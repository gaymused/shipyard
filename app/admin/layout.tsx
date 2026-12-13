import type { ReactNode } from 'react'
import type { Metadata } from 'next'
import { createPageMetadata } from '@/lib/metadata/site'
import './analytics.css'

export const metadata: Metadata = createPageMetadata({
  title: 'Analytics',
  description: 'Shipyard usage analytics and record operations.',
  path: '/admin',
  noIndex: true,
})

export default function AdminLayout({ children }: { children: ReactNode }) {
  return children
}
