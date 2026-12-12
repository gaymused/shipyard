'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import AppPage from '@/components/layout/AppPage'
import SignInButton from '@/components/auth/SignInButton'
import { useAuth } from '@/components/providers/SiweAuthProvider'
import { Button, Field, Notice, Skeleton } from '@/components/ui/Foundation'
import WorkspaceWebhooks from './WorkspaceWebhooks'
import WorkspaceHistory from './WorkspaceHistory'
import WorkspaceIncidents from './WorkspaceIncidents'
import WorkspaceOperations from './WorkspaceOperations'
import WorkspaceHealth from './WorkspaceHealth'
import ReleaseConfiguration from './ReleaseConfiguration'
import ReceiptRecovery from '@/components/transactions/ReceiptRecovery'

type Summary = { id: string; name: string; role: string }
type Release = {
  id: string
  application_id: string
  label: string
  source_hash: string
  created_at: string
  manifest: {
    version: number
    deployment: { address: string; network: string; environmentId: string }
  }
  release_notes: string
  documentation: string
  migration_report: string
}
type Detail = {
  workspace: Summary & { owner: string }
  applications: { id: string; name: string; description: string }[]
  members: { wallet: string; role: string }[]
  deployments: {
    id: string
    address: string
    environment_id: string
    source_hash: string
    consensus_environments: { network: string }
  }[]
  releases: Release[]
  transactions: {
    environment_id: string
    tx_id: string
    address: string
    method: string | null
    phase: string
    successful: boolean
    execution_result: string | null
    observed_at: string
  }[]
  audit: { id: number; actor_wallet: string; action: string; subject: string; created_at: string }[]
}
async function request(url: string, body?: Record<string, unknown>) {
  const response = await fetch(
    url,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }
      : { cache: 'no-store' }
  )
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Workspace records are unavailable.')
  return data
}
function values(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()
  return Object.fromEntries(new FormData(event.currentTarget))
}
function download(name: string, value: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' })
  )
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}
export default function Workspaces() {
  const { authenticated, sessionAddress } = useAuth()
  const [workspaces, setWorkspaces] = useState<Summary[]>([])
  const [selected, setSelected] = useState('')
  const [detail, setDetail] = useState<Detail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const [revision, setRevision] = useState(0)
  const [releaseDeployment, setReleaseDeployment] = useState('')
  const [configurationReady, setConfigurationReady] = useState(false)
  const [previousRelease, setPreviousRelease] = useState('')
  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!authenticated) return
      setLoading(true)
      setError(null)
      try {
        const data = await request('/api/workspaces')
        const found =
          selected && data.workspaces.some((w: Summary) => w.id === selected)
            ? await request(`/api/workspaces?workspaceId=${encodeURIComponent(selected)}`)
            : null
        if (signal?.aborted) return
        setWorkspaces(data.workspaces)
        setDetail(found)
      } catch (cause) {
        if (!signal?.aborted) {
          setError(cause instanceof Error ? cause.message : 'Workspace records are unavailable.')
          setDetail(null)
        }
      } finally {
        if (!signal?.aborted) setLoading(false)
      }
    },
    [authenticated, selected]
  )
  useEffect(() => {
    setDetail(null)
    setWorkspaces([])
    setReleaseDeployment('')
    setPreviousRelease('')
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load, sessionAddress, revision])
  async function mutate(action: string, data: Record<string, unknown>) {
    setPending(true)
    setError(null)
    setMessage('')
    try {
      const result = await request(
        action === 'release' ? '/api/workspaces/releases' : '/api/workspaces',
        {
          ...data,
          ...(action === 'release'
            ? { presentationRevision: Number(data.presentationRevision) }
            : {}),
          action,
          workspaceId: selected
        }
      )
      if (action === 'create') setSelected(result.id)
      setRevision((value) => value + 1)
      setMessage('Workspace records saved.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The update could not be saved.')
    } finally {
      setPending(false)
    }
  }
  const canEdit = detail && ['owner', 'editor'].includes(detail.workspace.role)
  const selectedDeployment = detail?.deployments.find((item) => item.id === releaseDeployment)
  const predecessor = detail?.releases.find((item) => item.id === previousRelease)
  return (
    <AppPage
      eyebrow="WORKSPACE / APPLICATIONS"
      title={
        <>
          Work that <em>lasts.</em>
        </>
      }
      description="Maintain applications with your team. Keep source, deployment evidence, release notes, and operational history together."
      actions={<SignInButton />}
    >
      {!authenticated ? (
        <Notice title="Your workspace belongs to your wallet">
          Sign in to create a private workspace or open one shared with you. Connecting a wallet and
          signing in are separate steps.
        </Notice>
      ) : (
        <>
          {error && (
            <Notice title="Workspace unavailable" error>
              {error}
              <Button variant="secondary" onClick={() => void load()}>
                Retry
              </Button>
            </Notice>
          )}
          {message && <p role="status">{message}</p>}
          <div className="sy-dashboard-grid">
            <section className="sy-panel sy-stack">
              <h2>Your workspaces</h2>
              <label className="sy-field">
                Workspace
                <select value={selected} onChange={(e) => setSelected(e.target.value)}>
                  <option value="">Choose a workspace</option>
                  {workspaces.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.role})
                    </option>
                  ))}
                </select>
              </label>
              <form className="sy-stack" onSubmit={(e) => void mutate('create', values(e))}>
                <Field label="New workspace name" name="name" required maxLength={120} />
                <Button type="submit" disabled={pending}>
                  Create private workspace
                </Button>
              </form>
              <p className="sy-caption">
                Members can see workspace records. Public contract data remains visible on its
                network.
              </p>
            </section>
            <section className="sy-panel sy-stack">
              <h2>{detail?.workspace.name || 'Application records'}</h2>
              {loading ? (
                <Skeleton label="Loading workspace" />
              ) : !detail ? (
                <p>Choose a workspace to maintain applications and releases.</p>
              ) : (
                <>
                  <p>Your access: {detail.workspace.role}</p>
                  {detail.applications.length ? (
                    <ul className="sy-record-list sy-workspace-records">
                      {detail.applications.map((a) => (
                        <li key={a.id}>
                          <strong>{a.name}</strong>
                          <p>{a.description}</p>
                          <span className="sy-caption break-all">Application ID: {a.id}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>No applications have been created.</p>
                  )}
                  {canEdit && (
                    <form
                      className="sy-stack"
                      onSubmit={(e) => void mutate('application', values(e))}
                    >
                      <h3>Create an application</h3>
                      <Field label="Application name" name="name" maxLength={120} required />
                      <Field label="Purpose" name="description" maxLength={4000} />
                      <Button type="submit" disabled={pending}>
                        Create application
                      </Button>
                    </form>
                  )}
                </>
              )}
            </section>
          </div>
          {detail && !loading && (
            <>
              <section className="sy-panel sy-stack">
                <h2>Immutable releases</h2>
                <p>
                  Publish a source-matched deployment made by a current workspace publisher. Each
                  release preserves its source hash, environment identity, runner, and SDK
                  provenance. Publishing performs no blockchain state migration.
                </p>
                {canEdit && (
                  <form className="sy-stack" onSubmit={(e) => void mutate('release', values(e))}>
                    <label className="sy-field">
                      Application
                      <select name="applicationId" required defaultValue="">
                        <option value="" disabled>
                          Choose an application
                        </option>
                        {detail.applications.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Field
                      label="Release label"
                      name="label"
                      required
                      maxLength={80}
                      placeholder="1.0.0"
                    />
                    <label className="sy-field">
                      Source-matched deployment
                      <select
                        name="deploymentId"
                        required
                        value={releaseDeployment}
                        onChange={(event) => setReleaseDeployment(event.target.value)}
                      >
                        <option value="" disabled>
                          Choose a recorded deployment
                        </option>
                        {detail.deployments.map((deployment) => (
                          <option key={deployment.id} value={deployment.id}>
                            {deployment.consensus_environments.network} · {deployment.address}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className="sy-caption">
                      Up to fifty latest source-matched deployments by current workspace publishers.
                      Recorded proof does not guarantee that a resettable environment still serves
                      the same contract. Review the release manifest’s exact environment identity.
                    </p>
                    <ReleaseConfiguration
                      key={`${selected}:${releaseDeployment}`}
                      workspaceId={selected}
                      deploymentId={releaseDeployment}
                      onReady={setConfigurationReady}
                    />
                    <label className="sy-field">
                      Release notes
                      <textarea name="notes" maxLength={8000} rows={3} />
                    </label>
                    <label className="sy-field">
                      Application documentation
                      <textarea name="documentation" maxLength={16000} rows={4} />
                    </label>
                    <label className="sy-field">
                      Previous release
                      <select
                        name="previousReleaseId"
                        value={previousRelease}
                        onChange={(event) => setPreviousRelease(event.target.value)}
                      >
                        <option value="">First release or independent release</option>
                        {detail.releases.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.label} ({r.application_id})
                          </option>
                        ))}
                      </select>
                    </label>
                    {predecessor && selectedDeployment && (
                      <Notice title="Review the release transition">
                        <p>
                          Source:{' '}
                          {predecessor.source_hash === selectedDeployment.source_hash
                            ? 'unchanged exact hash'
                            : 'different source hash'}
                          .
                        </p>
                        <p>
                          Environment:{' '}
                          {predecessor.manifest.deployment.environmentId ===
                          selectedDeployment.environment_id
                            ? 'same recorded environment'
                            : 'different environment; a separate recorded deployment is required'}
                          .
                        </p>
                        <p>
                          Target: {selectedDeployment.consensus_environments.network}. Publishing
                          links recorded deployments. It does not deploy code, copy state, upgrade a
                          contract, or roll back blockchain state. Describe any separately reviewed
                          redeployment or state-transfer steps in the migration report.
                        </p>
                      </Notice>
                    )}
                    <label className="sy-field">
                      Migration report
                      <textarea
                        name="migrationReport"
                        maxLength={8000}
                        rows={3}
                        required={Boolean(previousRelease)}
                        aria-describedby="migration-help"
                      />
                    </label>
                    <p id="migration-help" className="sy-caption">
                      Required when linking a previous release. Describe redeployment, state
                      transfer, compatibility, and recovery limits. Shipyard does not execute these
                      steps automatically.
                    </p>
                    <Button type="submit" disabled={pending || !configurationReady}>
                      Publish release
                    </Button>
                  </form>
                )}
                {detail.releases.length ? (
                  <ul className="sy-record-list sy-workspace-records">
                    {detail.releases.map((r) => (
                      <li key={r.id}>
                        <strong>{r.label}</strong>
                        <p>{r.release_notes || 'No release notes provided.'}</p>
                        <p className="break-all sy-caption">Source SHA-256: {r.source_hash}</p>
                        <div className="sy-inline-actions">
                          <Link
                            className="sy-text-link"
                            href={`/interact/${r.manifest.deployment.address}?network=${encodeURIComponent(r.manifest.deployment.network)}&environmentId=${encodeURIComponent(r.manifest.deployment.environmentId)}&from=workspaces${r.manifest.version === 2 ? `&workspaceId=${encodeURIComponent(selected)}&releaseId=${encodeURIComponent(r.id)}` : ''}`}
                          >
                            Open application ↗
                          </Link>
                          <Button
                            variant="secondary"
                            onClick={() => download(`shipyard-release-${r.id}.json`, r)}
                          >
                            Download release manifest
                          </Button>
                          <Button
                            variant="secondary"
                            onClick={async () => {
                              try {
                                const source = await request(
                                  `/api/workspaces?workspaceId=${encodeURIComponent(selected)}&releaseId=${encodeURIComponent(r.id)}`
                                )
                                download(`shipyard-source-${r.id}.json`, source)
                              } catch (cause) {
                                setError(
                                  cause instanceof Error
                                    ? cause.message
                                    : 'Source download is unavailable.'
                                )
                              }
                            }}
                          >
                            Download exact source
                          </Button>
                        </div>
                        <p className="sy-caption">
                          {r.manifest.version === 2
                            ? 'Application actions and examples are preserved in this release manifest.'
                            : 'Historical release: action configuration was not preserved. Its application link uses current deployment information.'}
                        </p>
                        {r.documentation && (
                          <details>
                            <summary>Documentation</summary>
                            <p className="whitespace-pre-wrap">{r.documentation}</p>
                          </details>
                        )}
                        {r.migration_report && (
                          <details>
                            <summary>Migration report</summary>
                            <p className="whitespace-pre-wrap">{r.migration_report}</p>
                          </details>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No releases have been published.</p>
                )}
                <p className="sy-caption">Showing the latest 100 releases in this workspace.</p>
              </section>
              <section className="sy-panel sy-stack">
                <h2>Recorded operations</h2>
                <p>
                  Latest confirmed observations for deployments in this workspace. Coverage includes
                  Shipyard’s recorded evidence and does not enumerate every network transaction.
                </p>
                {detail.transactions.length ? (
                  <ul className="sy-record-list sy-workspace-records">
                    {detail.transactions.map((t) => (
                      <li key={t.tx_id}>
                        <strong>{t.method || 'Deployment'}</strong>
                        <span>
                          {t.phase}
                          {t.phase === 'finalized'
                            ? t.successful
                              ? ' · execution succeeded'
                              : ' · execution did not succeed'
                            : ''}
                        </span>
                        <span className="break-all sy-caption">{t.tx_id}</span>
                        <span className="sy-caption">
                          {t.execution_result || 'Execution result unavailable'}
                        </span>
                        <Button
                          variant="secondary"
                          onClick={async () => {
                            try {
                              const receipt = await request(
                                `/api/receipts?environmentId=${encodeURIComponent(t.environment_id)}&hash=${encodeURIComponent(t.tx_id)}`
                              )
                              download(`shipyard-receipt-${t.tx_id}.json`, receipt)
                            } catch (cause) {
                              setError(
                                cause instanceof Error
                                  ? cause.message
                                  : 'The recorded receipt is unavailable.'
                              )
                            }
                          }}
                        >
                          Download recorded receipt
                        </Button>
                        {t.method && (
                          <ReceiptRecovery environmentId={t.environment_id} hash={t.tx_id} />
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No matching transaction observations have been recorded.</p>
                )}
                <p className="sy-caption">
                  Showing up to 100 latest observations. Receipts preserve recorded evidence.
                  Recovery checks read current protocol evidence for the original submitting wallet.
                </p>
              </section>
              <WorkspaceOperations
                key={`operations:${selected}:${sessionAddress}`}
                workspaceId={selected}
              />
              <WorkspaceHealth
                key={`health:${selected}:${sessionAddress}`}
                workspaceId={selected}
                releases={detail.releases}
              />
              <WorkspaceWebhooks
                key={`${selected}:${sessionAddress}`}
                workspaceId={selected}
                canEdit={!!canEdit}
              />
              <WorkspaceIncidents
                key={`incidents:${selected}:${sessionAddress}`}
                workspaceId={selected}
                canEdit={!!canEdit}
                publishers={[
                  ...new Set([
                    detail.workspace.owner,
                    ...detail.members
                      .filter((member) => member.role === 'editor')
                      .map((member) => member.wallet)
                  ])
                ]}
                applications={detail.applications}
                releases={detail.releases}
                transactions={detail.transactions}
              />
              <WorkspaceHistory
                key={`releases:${selected}:${sessionAddress}`}
                workspaceId={selected}
                section="releases"
              />
              <div className="sy-dashboard-grid">
                <section className="sy-panel sy-stack">
                  <h2>Membership</h2>
                  <p className="break-all">Owner: {detail.workspace.owner}</p>
                  <ul className="sy-record-list sy-workspace-records">
                    {detail.members.map((m) => (
                      <li key={m.wallet}>
                        <span className="break-all">{m.wallet}</span>
                        <span>{m.role}</span>
                      </li>
                    ))}
                  </ul>
                  {detail.workspace.role === 'owner' && (
                    <form className="sy-stack" onSubmit={(e) => void mutate('member', values(e))}>
                      <Field label="Member wallet address" name="wallet" required />
                      <label className="sy-field">
                        Access
                        <select name="role">
                          <option value="viewer">Viewer</option>
                          <option value="editor">Editor and publisher</option>
                          <option value="remove">Remove access</option>
                        </select>
                      </label>
                      <Button type="submit" disabled={pending}>
                        Update membership
                      </Button>
                    </form>
                  )}
                  <p className="sy-caption">
                    Viewers can read records. Editors can create applications and publish releases.
                    Only the owner can change membership.
                  </p>
                </section>
                <WorkspaceHistory
                  key={`audit:${selected}:${sessionAddress}`}
                  workspaceId={selected}
                />
              </div>
            </>
          )}
        </>
      )}
    </AppPage>
  )
}
