import type { Metadata } from 'next'
import DesignReference from './reference'

export const metadata: Metadata = {
  title: 'Design reference | Shipyard',
  robots: { index: false, follow: false },
}

export default function DesignSystemPage() {
  return <DesignReference />
}
