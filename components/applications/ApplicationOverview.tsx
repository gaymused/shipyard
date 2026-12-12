'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import type { ContractMethod } from 'genlayer-js/types'
import type { NetworkId } from '@/types'
import type { RuntimeSchema } from '@/lib/genlayer/validation'
import {
  parsePresentation,
  validatePresentationSchema,
  type ApplicationAction,
  type ApplicationPresentation,
  type PresentationRecord
} from '@/lib/applications/presentation'
import { useAuth } from '@/components/providers/SiweAuthProvider'
import SignInButton from '@/components/auth/SignInButton'
import { Badge, Button, Field, Notice } from '@/components/ui/Foundation'
import ApplicationReports from './ApplicationReports'
import ContractRewards from './ContractRewards'

type RecordedDeployment = {
  id: string
  address: string
  network: NetworkId
  environmentId: string
  transactionId: string
  deployer: string
  sourceMatched: boolean
  sourceHash: string | null
  compatibility: string
  deployedAt: string | null
  confirmedAt: string
}
type Details = {
  deployment: RecordedDeployment | null
  presentation: PresentationRecord | null
  release?: { id: string; label: string; documentation: string; notes: string }
}
const empty: ApplicationPresentation = {
  name: '',
  purpose: '',
  category: '',
  maintenance: 'active',
  maintenanceNote: '',
  actions: []
}

function PresentationEditor({
  deployment,
  record,
  schema,
  onSaved
}: {
  deployment: RecordedDeployment
  record: PresentationRecord | null
  schema: RuntimeSchema
  onSaved: () => void
}) {
  const auth = useAuth()
  const [draft, setDraft] = useState<ApplicationPresentation>(record?.presentation ?? empty)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const canSave =
    auth.authenticated && auth.sessionAddress?.toLowerCase() === deployment.deployer.toLowerCase()
  const update = (name: keyof ApplicationPresentation, value: unknown) =>
    setDraft((previous) => ({ ...previous, [name]: value }))
  function actionChange(method: string, change: Partial<ApplicationAction>) {
    setDraft((previous) => ({
      ...previous,
      actions: previous.actions.map((action) =>
        action.method === method ? { ...action, ...change } : action
      )
    }))
  }
  async function save() {
    if (!canSave || saving) return
    setSaving(true)
    setError(null)
    try {
      const presentation = parsePresentation(draft)
      validatePresentationSchema(presentation, schema)
      const response = await fetch('/api/applications', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          network: deployment.network,
          address: deployment.address,
          environmentId: deployment.environmentId,
          expectedRevision: record?.revision ?? 0,
          presentation
        })
      })
      const result = await response.json()
      if (!response.ok)
        throw new Error(result.error ?? 'Application information could not be saved.')
      onSaved()
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Application information could not be saved.'
      )
    } finally {
      setSaving(false)
    }
  }
  return (
    <details className="sy-details">
      <summary>Configure application information and actions</summary>
      <div className="sy-stack" style={{ paddingTop: 24 }}>
        <p>
          Only the recorded deploying wallet can save changes. A new immutable presentation revision
          is created for this deployment; contract state, source, and permissions are checked
          independently.
        </p>
        <SignInButton />
        {auth.authenticated && !canSave && (
          <Notice title="Deploying wallet required">
            Sign in as {deployment.deployer} to configure this application.
          </Notice>
        )}
        <fieldset disabled={saving || !canSave} className="sy-stack">
          <legend>Publisher-provided information</legend>
          <Field
            label="Application name"
            maxLength={120}
            value={draft.name}
            onChange={(event) => update('name', event.target.value)}
          />
          <div className="sy-field">
            <label htmlFor="application-purpose">Purpose and intended use</label>
            <textarea
              id="application-purpose"
              rows={4}
              maxLength={4000}
              value={draft.purpose}
              onChange={(event) => update('purpose', event.target.value)}
            />
          </div>
          <Field
            label="Category"
            maxLength={60}
            value={draft.category}
            onChange={(event) => update('category', event.target.value)}
            hint="A publisher-provided category, not an endorsement."
          />
          <div className="sy-field">
            <label htmlFor="application-maintenance">Maintenance status</label>
            <select
              id="application-maintenance"
              value={draft.maintenance}
              onChange={(event) => update('maintenance', event.target.value)}
            >
              <option value="active">Active</option>
              <option value="maintenance">Maintenance</option>
              <option value="retired">Retired</option>
            </select>
          </div>
          <Field
            label="Maintenance explanation"
            maxLength={1000}
            value={draft.maintenanceNote}
            onChange={(event) => update('maintenanceNote', event.target.value)}
            hint="This is your report, not independent availability monitoring."
          />
          <h3>Application actions</h3>
          {!!draft.actions.length && (
            <Button variant="secondary" onClick={() => update('actions', [])}>
              Clear configured actions
            </Button>
          )}
          <p className="sy-caption">
            Choose up to twelve current public methods. Labels explain the action; runtime types and
            fee review remain authoritative. Examples are filled only when a user selects them.
          </p>
          {Object.entries(schema.methods)
            .slice(0, 100)
            .map(([name, method]) => {
              const action = draft.actions.find((item) => item.method === name)
              return (
                <div className="sy-panel sy-stack" key={name}>
                  <label className="sy-check">
                    <input
                      type="checkbox"
                      checked={Boolean(action)}
                      disabled={saving || !canSave || (!action && draft.actions.length >= 12)}
                      onChange={(event) =>
                        setDraft((previous) => ({
                          ...previous,
                          actions: event.target.checked
                            ? [
                                ...previous.actions,
                                {
                                  method: name,
                                  label: name,
                                  description: '',
                                  readonly: method.readonly,
                                  inputs: [
                                    ...method.params.map(([name]) => name),
                                    ...Object.keys(method.kwparams)
                                  ].map((name) => ({ name, label: name, help: '' }))
                                }
                              ]
                            : previous.actions.filter((item) => item.method !== name)
                        }))
                      }
                    />
                    {name} · {method.readonly ? 'read' : method.payable ? 'payable write' : 'write'}
                  </label>
                  {action && (
                    <>
                      <Field
                        label={`Action label for ${name}`}
                        maxLength={80}
                        value={action.label}
                        onChange={(event) => actionChange(name, { label: event.target.value })}
                      />
                      <Field
                        label={`Action explanation for ${name}`}
                        maxLength={1000}
                        value={action.description}
                        onChange={(event) =>
                          actionChange(name, { description: event.target.value })
                        }
                      />
                      {action.inputs.map((input) => (
                        <div className="sy-stack" key={input.name}>
                          <Field
                            label={`Label for ${name}.${input.name}`}
                            maxLength={100}
                            value={input.label}
                            onChange={(event) =>
                              actionChange(name, {
                                inputs: action.inputs.map((item) =>
                                  item.name === input.name
                                    ? { ...item, label: event.target.value }
                                    : item
                                )
                              })
                            }
                          />
                          <Field
                            label={`Explanation for ${name}.${input.name}`}
                            maxLength={500}
                            value={input.help}
                            onChange={(event) =>
                              actionChange(name, {
                                inputs: action.inputs.map((item) =>
                                  item.name === input.name
                                    ? { ...item, help: event.target.value }
                                    : item
                                )
                              })
                            }
                          />
                          <Field
                            label={`Example for ${name}.${input.name}`}
                            maxLength={2048}
                            value={input.example ?? ''}
                            onChange={(event) =>
                              actionChange(name, {
                                inputs: action.inputs.map((item) =>
                                  item.name === input.name
                                    ? { ...item, example: event.target.value }
                                    : item
                                )
                              })
                            }
                          />
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )
            })}
          <Button onClick={() => void save()} disabled={saving || !canSave}>
            {saving ? 'Checking evidence and saving…' : 'Save application information'}
          </Button>
        </fieldset>
        {error && (
          <Notice title="Application update needs attention" error>
            {error}
          </Notice>
        )}
      </div>
    </details>
  )
}

export default function ApplicationOverview({
  address,
  network,
  environmentId,
  schema,
  renderAction,
  releaseContext
}: {
  address: string
  network: NetworkId
  environmentId: string | null
  schema: RuntimeSchema | null
  renderAction: (action: ApplicationAction, method: ContractMethod) => ReactNode
  releaseContext?: { workspaceId: string; releaseId: string }
}) {
  const { authenticated, sessionAddress } = useAuth()
  const workspaceId = releaseContext?.workspaceId
  const releaseId = releaseContext?.releaseId
  const [details, setDetails] = useState<Details | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [revision, refresh] = useState(0)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setDetails(null)
    setError(null)
    setLoading(false)
    if (!/^0x[0-9a-f]{40}$/i.test(address) || network === 'localnet' || !environmentId)
      return () => controller.abort()
    setLoading(true)
    void (async () => {
      try {
        const response = await fetch(
          workspaceId && releaseId
            ? `/api/workspaces/releases?workspaceId=${encodeURIComponent(workspaceId)}&releaseId=${encodeURIComponent(releaseId)}`
            : `/api/applications?network=${network}&address=${encodeURIComponent(address)}&environmentId=${encodeURIComponent(environmentId)}`,
          { signal: controller.signal, cache: 'no-store' }
        )
        const result = await response.json()
        if (!response.ok) throw new Error(result.error ?? 'Application information is unavailable.')
        if (
          releaseId &&
          (!result.presentation ||
            result.release?.id !== releaseId ||
            result.deployment?.address?.toLowerCase() !== address.toLowerCase() ||
            result.deployment?.network !== network ||
            result.deployment?.environmentId !== environmentId)
        )
          throw new Error(
            'This release has no pinned configuration for the requested deployment. Open its original workspace link.'
          )
        if (result.presentation)
          result.presentation.presentation = parsePresentation(result.presentation.presentation)
        if (!controller.signal.aborted) setDetails(result)
      } catch (cause) {
        if (!controller.signal.aborted)
          setError(
            cause instanceof Error ? cause.message : 'Application information is unavailable.'
          )
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    })()
    return () => controller.abort()
  }, [
    address,
    network,
    environmentId,
    revision,
    workspaceId,
    releaseId,
    authenticated,
    sessionAddress
  ])
  if (error)
    return (
      <Notice title="Application information unavailable">
        {error} Current contract methods remain independently available below.
        {releaseId && <SignInButton />}
        <Button variant="secondary" onClick={() => refresh((value) => value + 1)}>
          Retry application information
        </Button>
      </Notice>
    )
  if (loading)
    return (
      <p role="status" aria-busy="true">
        Loading application information…
      </p>
    )
  if (!details?.deployment) return null
  const deployment = details.deployment,
    record = details.presentation,
    presentation = record?.presentation
  const actions =
    presentation?.actions.filter((action) => {
      if (!schema) return false
      try {
        validatePresentationSchema({ ...presentation, actions: [action] }, schema)
        return true
      } catch {
        return false
      }
    }) ?? []
  return (
    <section className="sy-stack" aria-label="Application details">
      <div className="sy-panel sy-stack">
        <p className="sy-eyebrow">APPLICATION / INFORMATION</p>
        <h2>{presentation?.name ?? 'Recorded contract deployment'}</h2>
        {details.release && (
          <p className="sy-caption">
            Release {details.release.label}. Actions and examples are preserved from configuration
            revision {record?.revision}. Later deployment edits do not change this release.
          </p>
        )}
        <p>
          {presentation?.purpose ??
            'The deployer has not supplied an application description. Inspect the current public methods below before using this contract.'}
        </p>
        {presentation && (
          <div className="sy-inline-actions">
            <Badge>{presentation.category || 'Uncategorised'}</Badge>
            <Badge>Publisher reports: {presentation.maintenance}</Badge>
            <span className="sy-caption">
              Presentation revision {record!.revision}. Published{' '}
              {new Date(record!.updatedAt).toLocaleString()}.
            </span>
          </div>
        )}
        {presentation?.maintenanceNote && <p>{presentation.maintenanceNote}</p>}
        <p className="sy-caption">
          Application names, descriptions, examples, and maintenance reports are provided by the
          recorded deployer. They are not independently verified facts or a security review.
        </p>
        <details className="sy-details">
          <summary>View deployment evidence</summary>
          <dl className="sy-facts">
            <div>
              <dt>Recorded deployer and publisher</dt>
              <dd className="sy-break">
                <Link className="sy-text-link" href={`/builders/${deployment.deployer}`}>
                  {deployment.deployer}
                </Link>
              </dd>
            </div>
            <div>
              <dt>Consensus environment</dt>
              <dd className="sy-break">{deployment.environmentId}</dd>
            </div>
            <div>
              <dt>Deployment transaction</dt>
              <dd className="sy-break">{deployment.transactionId}</dd>
            </div>
            <div>
              <dt>Source identity</dt>
              <dd className="sy-break">
                {deployment.sourceMatched
                  ? 'Exact deployment source matched'
                  : 'Source match not established'}
              </dd>
            </div>
          </dl>
        </details>
        <p>
          Read actions need no signature. Writes request wallet approval and a live fee review.
          Payable methods show transferred GEN separately. Contract code enforces caller
          permissions; a publisher label cannot grant access.
        </p>
        {presentation?.maintenance !== 'active' && presentation && (
          <Notice title="Publisher maintenance notice">
            The publisher reports this application as {presentation.maintenance}. Review the
            explanation and current runtime before submitting an action.
          </Notice>
        )}
        {details.release?.documentation && (
          <details className="sy-details">
            <summary>Release documentation</summary>
            <p className="whitespace-pre-wrap">{details.release.documentation}</p>
          </details>
        )}
        {details.release?.notes && (
          <details className="sy-details">
            <summary>Release notes</summary>
            <p className="whitespace-pre-wrap">{details.release.notes}</p>
          </details>
        )}
        {schema && !releaseId && (
          <PresentationEditor
            key={`${deployment.id}:${record?.revision ?? 0}`}
            deployment={deployment}
            record={record}
            schema={schema}
            onSaved={() => refresh((value) => value + 1)}
          />
        )}
        <ApplicationReports
          key={`${deployment.id}:${sessionAddress}`}
          deploymentId={deployment.id}
        />
        <ContractRewards key={`rewards:${deployment.id}`} deploymentId={deployment.id} />
      </div>
      {presentation && (
        <>
          <h2>Use this application</h2>
          {!actions.length ? (
            <Notice title="No current configured actions">
              Use the current contract methods below. A publisher action is shown only when its
              method and arguments still match the runtime.
            </Notice>
          ) : (
            actions.map((action) => renderAction(action, schema!.methods[action.method]))
          )}
          {actions.length !== presentation.actions.length && (
            <Notice title="Some publisher actions are unavailable">
              Their saved method or argument configuration no longer matches the current runtime.
              The deployer must review and update it.
            </Notice>
          )}
        </>
      )}
    </section>
  )
}
