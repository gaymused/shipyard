import type { Metadata } from 'next'
import SavedApplications from '@/components/applications/SavedApplications'
export const metadata: Metadata = {
  title: 'Saved applications',
  description: 'Organize exact deployment references and follow private in-app alerts.'
}
export default function SavedPage() {
  return <SavedApplications />
}
