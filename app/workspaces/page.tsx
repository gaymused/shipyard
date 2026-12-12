import type { Metadata } from 'next'
import Workspaces from '@/components/workspaces/Workspaces'

export const metadata: Metadata = {
  title: 'Workspaces',
  description: 'Maintain private application workspaces, membership, and reproducible releases.'
}
export default function WorkspacesPage() {
  return <Workspaces />
}
