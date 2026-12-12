import Link from 'next/link'
import AppPage from '@/components/layout/AppPage'

export default function NotFound() {
  return (
    <AppPage
      eyebrow="APPLICATION / 404"
      title={
        <>
          A different <em>starting point.</em>
        </>
      }
      description="This page could not be found. Check the address or return to the recorded contracts in Discover."
    >
      <div className="sy-inline-actions">
        <Link className="sy-button sy-button-primary" href="/registry">
          Open Discover
        </Link>
        <Link className="sy-button sy-button-secondary" href="/dashboard">
          Open Overview
        </Link>
      </div>
    </AppPage>
  )
}
