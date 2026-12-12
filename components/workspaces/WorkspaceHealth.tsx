'use client'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button, Notice } from '@/components/ui/Foundation'

type Health = {
  status: string
  environment: string
  source: string
  schema: string
  checkedAt: string
  elapsedMs: number
  scope: string
}
export default function WorkspaceHealth({
  workspaceId,
  releases
}: {
  workspaceId: string
  releases: { id: string; label: string }[]
}) {
  const [result, setResult] = useState<Health | null>(null),
    [error, setError] = useState<string | null>(null),
    [pending, setPending] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  async function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    setResult(null)
    setError(null)
    const releaseId = String(new FormData(event.currentTarget).get('releaseId') ?? '')
    try {
      const response = await fetch(
        '/api/workspaces/health?' + new URLSearchParams({ workspaceId, releaseId }),
        { cache: 'no-store', signal: controller.signal }
      )
      const value = await response.json()
      if (!response.ok) throw new Error(value.error || 'Deployment check unavailable.')
      if (!controller.signal.aborted) setResult(value)
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(cause instanceof Error ? cause.message : 'Deployment check unavailable.')
    } finally {
      if (!controller.signal.aborted) setPending(false)
    }
  }
  return (
    <section className="sy-panel sy-stack" aria-labelledby="workspace-health-title">
      <h2 id="workspace-health-title">Deployment availability and drift</h2>
      <p>
        Compare a recent release with its currently configured network. This runs only when
        requested and does not submit a transaction.
      </p>
      <form className="sy-stack" onSubmit={(event) => void inspect(event)}>
        <label className="sy-field">
          Release to inspect
          <select name="releaseId" required disabled={pending || !releases.length}>
            {releases.map((release) => (
              <option key={release.id} value={release.id}>
                {release.label} · {release.id}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" disabled={pending || !releases.length}>
          {pending ? 'Checking deployment…' : 'Inspect current deployment'}
        </Button>
      </form>
      {error && (
        <Notice title="Deployment check unavailable" error>
          {error}
        </Notice>
      )}
      {result && (
        <>
          <dl className="sy-stack">
            <div>
              <dt>Current observation</dt>
              <dd>{result.status}</dd>
            </div>
            <div>
              <dt>Environment identity</dt>
              <dd>{result.environment}</dd>
            </div>
            <div>
              <dt>Source bytes</dt>
              <dd>{result.source}</dd>
            </div>
            <div>
              <dt>Runtime schema</dt>
              <dd>{result.schema}</dd>
            </div>
          </dl>
          <time>{new Date(result.checkedAt).toLocaleString()}</time>
          <p className="sy-caption">{result.scope}</p>
        </>
      )}
    </section>
  )
}
