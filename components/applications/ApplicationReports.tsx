'use client'
import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '@/components/providers/SiweAuthProvider'
import SignInButton from '@/components/auth/SignInButton'
import { Button, Field, Notice } from '@/components/ui/Foundation'
type Report = {
  id: string
  reporter_wallet: string
  category: string
  details: string
  status: string
  revision: number
  updates: {
    revision: number
    actor_role: string
    status: string
    message: string
    created_at: string
  }[]
}
type Reports = { publisher: boolean; moderator: boolean; reports: Report[]; coverage: string }
export default function ApplicationReports({ deploymentId }: { deploymentId: string }) {
  const auth = useAuth(),
    [data, setData] = useState<Reports | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [revision, refresh] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setData(null)
    setError('')
    if (auth.authenticated)
      void fetch(`/api/applications/reports?deploymentId=${encodeURIComponent(deploymentId)}`, {
        signal: controller.signal,
        cache: 'no-store'
      })
        .then(async (response) => {
          const result = await response.json()
          if (!response.ok) throw new Error(result.error || 'Reports are unavailable.')
          if (!controller.signal.aborted) setData(result)
        })
        .catch((cause) => {
          if (!controller.signal.aborted)
            setError(cause instanceof Error ? cause.message : 'Reports are unavailable.')
        })
    return () => controller.abort()
  }, [deploymentId, auth.authenticated, auth.sessionAddress, revision])
  async function submit(event: FormEvent<HTMLFormElement>, extra: Record<string, unknown>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    const body = { ...Object.fromEntries(new FormData(event.currentTarget)), ...extra }
    try {
      const response = await fetch('/api/applications/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'The report could not be saved.')
      setNotice(
        'Report history saved. This does not change contract evidence, reputation or listing status.'
      )
      refresh((value) => value + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The report could not be saved.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <details className="sy-details">
      <summary>Report an application concern</summary>
      <div className="sy-stack">
        <p>
          Report misleading information, impersonation, spam or an unsafe action. Reports are
          allegations and do not automatically hide applications or alter verified deployment
          evidence.
        </p>
        <p className="sy-caption">
          Your wallet address, report and updates are visible to you, the recorded publisher and
          appointed moderators. Do not include keys, signatures, secrets or private personal
          information. History is retained; withdrawal closes a report without erasing its audit
          trail.
        </p>
        <SignInButton />
        {error && (
          <Notice title="Report unavailable" error>
            {error}
          </Notice>
        )}
        {notice && <p role="status">{notice}</p>}
        {auth.authenticated && (
          <>
            <form
              className="sy-stack"
              onSubmit={(event) => void submit(event, { action: 'file', deploymentId })}
            >
              <label className="sy-field">
                Concern category
                <select name="category" required>
                  <option value="misleading-description">Misleading description</option>
                  <option value="impersonation">Impersonation</option>
                  <option value="spam">Spam</option>
                  <option value="unsafe-action">Unsafe action</option>
                  <option value="other">Other factual concern</option>
                </select>
              </label>
              <label className="sy-field">
                Report details
                <textarea name="details" minLength={10} maxLength={2000} rows={4} required />
              </label>
              <Button type="submit" disabled={busy}>
                Submit concern for review
              </Button>
            </form>
            {data && (
              <>
                <p className="sy-caption">{data.coverage}</p>
                {!data.reports.length && <p>No reports are visible to this wallet.</p>}
                <ul className="sy-record-list sy-workspace-records">
                  {data.reports.map((report) => (
                    <li key={report.id}>
                      <strong>
                        {report.category.replaceAll('-', ' ')} ·{' '}
                        {report.status.replaceAll('-', ' ')}
                      </strong>
                      <p className="whitespace-pre-wrap">{report.details}</p>
                      <details>
                        <summary>Report history</summary>
                        <ol>
                          {report.updates.map((update) => (
                            <li key={update.revision}>
                              <p>
                                {update.actor_role}: {update.message}
                              </p>
                              <span className="sy-caption">
                                {update.status} · {new Date(update.created_at).toLocaleString()}
                              </span>
                            </li>
                          ))}
                        </ol>
                      </details>
                      {['open', 'publisher-responded'].includes(report.status) && (
                        <form
                          className="sy-stack"
                          onSubmit={(event) =>
                            void submit(event, { reportId: report.id, revision: report.revision })
                          }
                        >
                          <label className="sy-field">
                            Report action
                            <select name="action" required defaultValue="">
                              <option value="" disabled>
                                Choose your action
                              </option>
                              {report.reporter_wallet === auth.sessionAddress?.toLowerCase() && (
                                <option value="withdraw">Withdraw my report</option>
                              )}
                              {data.publisher && (
                                <option value="respond">Respond as publisher</option>
                              )}
                              {data.moderator && (
                                <>
                                  <option value="resolve">Record moderator resolution</option>
                                  <option value="dismiss">Dismiss with explanation</option>
                                </>
                              )}
                            </select>
                          </label>
                          <Field label="Explanation" name="message" required maxLength={2000} />
                          <Button type="submit" disabled={busy}>
                            Save report update
                          </Button>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </div>
    </details>
  )
}
