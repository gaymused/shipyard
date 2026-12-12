'use client'
import AppPage from '@/components/layout/AppPage'
import { Button, Notice } from '@/components/ui/Foundation'

export default function ApplicationError({
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <AppPage
      eyebrow="APPLICATION / UNAVAILABLE"
      title={
        <>
          This view needs <em>another try.</em>
        </>
      }
      description="The requested view could not finish loading. A page error does not establish whether a submitted transaction succeeded or failed."
    >
      <Notice title="Keep submitted transaction identities">
        Open Transactions to inspect retained browser records before submitting the same action
        again.
      </Notice>
      <div className="sy-inline-actions" style={{ marginTop: 24 }}>
        <Button onClick={reset}>Try loading this view again</Button>
        <a className="sy-button sy-button-secondary" href="/history">
          Open Transactions
        </a>
        <a className="sy-text-link" href="/dashboard">
          Return to Overview
        </a>
      </div>
    </AppPage>
  )
}
