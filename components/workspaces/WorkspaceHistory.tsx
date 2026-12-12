'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Notice } from '@/components/ui/Foundation'

type Row = {
  historyId: string
  actor: string
  action: string
  subject: string
  createdAt: string
  details: Record<string, unknown>
}
type Page = {
  section: string
  snapshot: string
  rows: Row[]
  hasMore: boolean
  nextCursor: string | null
  coverage: string
}
function download(value: unknown, name: string) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' })
  )
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export default function WorkspaceHistory({
  workspaceId,
  section = 'audit',
  incidentId
}: {
  workspaceId: string
  section?: 'audit' | 'releases' | 'incident'
  incidentId?: string
}) {
  const [page, setPage] = useState<Page | null>(null),
    [error, setError] = useState<string | null>(null),
    [busy, setBusy] = useState(false)
  const [exportCursor, setExportCursor] = useState<string | null | undefined>(undefined),
    [exportCount, setExportCount] = useState(0)
  const controller = useRef<AbortController | null>(null),
    alive = useRef(true)
  const read = useCallback(
    async (cursor?: string | null, signal?: AbortSignal): Promise<Page> => {
      const query = new URLSearchParams({
        workspaceId,
        section,
        ...(incidentId ? { incidentId } : {}),
        ...(cursor ? { cursor } : {})
      })
      const response = await fetch('/api/workspaces/history?' + query, {
        cache: 'no-store',
        signal
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'History is unavailable.')
      return result
    },
    [workspaceId, section, incidentId]
  )
  useEffect(() => {
    alive.current = true
    const request = new AbortController()
    controller.current = request
    setBusy(true)
    setPage(null)
    setError(null)
    setExportCursor(undefined)
    setExportCount(0)
    void read(null, request.signal)
      .then((result) => {
        if (alive.current && !request.signal.aborted) setPage(result)
      })
      .catch((cause) => {
        if (!request.signal.aborted)
          setError(cause instanceof Error ? cause.message : 'History is unavailable.')
      })
      .finally(() => {
        if (alive.current && !request.signal.aborted) setBusy(false)
      })
    return () => {
      alive.current = false
      request.abort()
      controller.current?.abort()
    }
  }, [read])
  async function load(cursor?: string | null) {
    setBusy(true)
    setError(null)
    const request = new AbortController()
    controller.current = request
    try {
      const result = await read(cursor, request.signal)
      if (alive.current) setPage(result)
    } catch (cause) {
      if (!request.signal.aborted && alive.current)
        setError(cause instanceof Error ? cause.message : 'History is unavailable.')
    } finally {
      if (alive.current) setBusy(false)
    }
  }
  async function exportBatch() {
    if (exportCursor === null) return
    setBusy(true)
    setError(null)
    const request = new AbortController()
    controller.current = request
    const rows: Row[] = []
    let cursor: string | null | undefined = exportCursor,
      snapshot = '',
      failure: unknown
    try {
      // Bounded exports keep browser memory and API use predictable. Each
      // successful page advances the continuation only after its rows are held.
      for (let index = 0; index < 10; index++) {
        const result = await read(cursor, request.signal)
        snapshot = result.snapshot
        rows.push(...result.rows)
        cursor = result.nextCursor
        if (!cursor) break
      }
    } catch (cause) {
      failure = cause
    } finally {
      if (alive.current && !request.signal.aborted) {
        if (rows.length) {
          download(
            {
              kind: 'shipyard-workspace-history',
              version: 1,
              workspaceId,
              section,
              incidentId: incidentId ?? null,
              snapshot,
              rows,
              scope: 'One ordered export batch from an immutable history snapshot.',
              hasEarlierRecords: !!cursor,
              exportStartedAtNewest: exportCount === 0,
              rowsExportedIncludingThisBatch: exportCount + rows.length,
              completeThroughSnapshot: !cursor && !failure
            },
            `shipyard-${section}-${workspaceId}-${exportCount + 1}.json`
          )
          setExportCount((count) => count + rows.length)
          setExportCursor(cursor)
        } else if (!failure) {
          setExportCursor(null)
        }
        if (failure)
          setError(
            failure instanceof Error
              ? failure.message
              : 'The export stopped. Successfully downloaded batches remain available.'
          )
        setBusy(false)
      }
    }
  }
  return (
    <section
      className="sy-panel sy-stack"
      aria-label={
        section === 'audit'
          ? 'Workspace history'
          : section === 'releases'
            ? 'Release history'
            : 'Incident history'
      }
    >
      <h2>
        {section === 'audit'
          ? 'Workspace history'
          : section === 'releases'
            ? 'Release history'
            : 'Incident history'}
      </h2>
      <p>
        Immutable records with a fixed history boundary. Every page checks current workspace
        membership.
      </p>
      {error && (
        <Notice title="History unavailable" error>
          {error}
        </Notice>
      )}
      <div className="sy-inline-actions">
        <Button variant="secondary" disabled={busy} onClick={() => void load()}>
          Latest history
        </Button>
        <Button
          variant="secondary"
          disabled={busy || !page?.hasMore}
          onClick={() => void load(page?.nextCursor)}
        >
          Earlier records
        </Button>
        <Button
          variant="quiet"
          disabled={busy || !page}
          onClick={() =>
            page &&
            download(
              {
                ...page,
                nextCursor: undefined,
                workspaceId,
                incidentId: incidentId ?? null,
                scope: 'Displayed history page only'
              },
              `shipyard-${section}-page.json`
            )
          }
        >
          Export displayed page
        </Button>
      </div>
      {busy && <p role="status">Loading history…</p>}
      {page?.rows.length ? (
        <ul className="sy-record-list sy-workspace-records">
          {page.rows.map((row) => (
            <li key={row.historyId}>
              <strong>{row.action}</strong>
              <span className="sy-caption break-all">{row.subject}</span>
              <span className="sy-caption break-all">Recorded by {row.actor}</span>
              <time>{new Date(row.createdAt).toLocaleString()}</time>
              {typeof row.details.message === 'string' && (
                <p className="whitespace-pre-wrap">{row.details.message}</p>
              )}
              {typeof row.details.status === 'string' && <span>{row.details.status}</span>}
              {typeof row.details.label === 'string' && <span>Release: {row.details.label}</span>}
              <details>
                <summary>Recorded details</summary>
                <pre className="sy-code-input whitespace-pre-wrap break-all">
                  {JSON.stringify(row.details, null, 2)}
                </pre>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        page && <p>No matching history is recorded.</p>
      )}
      {page && (
        <p className="sy-caption">
          {page.coverage} Showing up to fifty records through history ID {page.snapshot}.
        </p>
      )}
      <div className="sy-stack">
        <h3>Full-history export</h3>
        <p className="sy-caption">
          Download up to five hundred records per file, starting with the newest. Continue until the
          export is complete. Cursors expire after fifteen minutes; an expired export must restart
          from the newest snapshot. No automatic history deletion is configured.
        </p>
        <Button
          variant="secondary"
          disabled={busy || exportCursor === null}
          onClick={() => void exportBatch()}
        >
          {exportCursor === undefined
            ? 'Start history export'
            : exportCursor === null
              ? 'History export complete'
              : 'Download next export batch'}
        </Button>
        {exportCount > 0 && (
          <p role="status">
            {exportCount} records downloaded
            {exportCursor === null
              ? ' · complete through the captured history boundary.'
              : '. Earlier records remain.'}
          </p>
        )}
        {exportCount > 0 && (
          <Button
            variant="quiet"
            disabled={busy}
            onClick={() => {
              setExportCursor(undefined)
              setExportCount(0)
            }}
          >
            Restart export from latest history
          </Button>
        )}
      </div>
    </section>
  )
}
