import { createPageMetadata, DEFAULT_DESCRIPTION, DEFAULT_TITLE } from '@/lib/metadata/site'
import ReferenceLanding from '@/components/landing/reference/ReferenceLanding'

export const metadata = createPageMetadata({ title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, path: '/', absoluteTitle: true })

export default function HomePage() {
  return <ReferenceLanding />
}
