'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { isAddress, parseEther } from 'viem'
import type { ContractMethod } from 'genlayer-js/types'
import { useConnection } from 'wagmi'
import { useAuth } from '@/components/providers/SiweAuthProvider'
import { useDeployStore } from '@/hooks/useDeployStore'
import { useReadMethod, useWriteMethod } from '@/hooks/useContract'
import { createReadClient, checkedAddress } from '@/lib/genlayer/client'
import { verifyNetwork } from '@/lib/genlayer/capabilities'
import { readEnvironmentIdentity } from '@/lib/genlayer/environment'
import { checkedRuntimeSchema, type RuntimeSchema } from '@/lib/genlayer/validation'
import { encodeFormInvocation } from '@/lib/genlayer/form-values'
import { parseContract } from '@/lib/genlayer/parser'
import { readCachedSource } from '@/lib/genlayer/source-cache'
import { contractReadBlocker, NETWORKS } from '@/lib/genlayer/networks'
import { finalizedProbeAddress, isProbeDeployment } from '@/lib/genlayer/finalized-read-probes'
import FinalizedProbeRead from './FinalizedProbeRead'
import type { NetworkId } from '@/types'
import {
  Badge,
  Button,
  EmptyState,
  Field,
  Notice,
  Skeleton,
  Tabs
} from '@/components/ui/Foundation'
import RuntimeArguments from '@/components/contracts/RuntimeArguments'
import SignInButton from '@/components/auth/SignInButton'
import { ConnectButton } from '@/components/wallet/ConnectButton'
import TransactionStatus from '@/components/transactions/TransactionStatus'
import ApplicationOverview from '@/components/applications/ApplicationOverview'
import type { ApplicationAction } from '@/lib/applications/presentation'

type SourceEvidence = {
  source: string | null
  verified: boolean
  deployer: string | null
  sourceHash?: string
  environmentId?: string
  evidence?: string
}
const short = (value: string) => `${value.slice(0, 10)}…${value.slice(-6)}`

function MethodCard({
  address,
  network,
  name,
  method,
  action,
  environmentId
}: {
  address: string
  network: NetworkId
  name: string
  method: ContractMethod
  action?: ApplicationAction
  environmentId: string | null
}) {
  const read = useReadMethod(address, name),
    write = useWriteMethod(address, name)
  const { isConnected } = useConnection()
  const [values, setValues] = useState<Record<string, string>>({})
  const [value, setValue] = useState('0')
  const [error, setError] = useState<string | null>(null)
  const busy = method.readonly ? read.loading : write.loading
  const execute = async () => {
    try {
      const encoded = encodeFormInvocation(values, method)
      setError(null)
      if (method.readonly)
        await read.call(encoded.args, network, encoded.kwargs, environmentId ?? undefined)
      else {
        if (!/^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/.test(value.trim()))
          throw new Error('Enter a nonnegative GEN amount with up to 18 decimal places.')
        await write.execute(
          encoded.args,
          network,
          method.payable ? parseEther(value.trim()) : 0n,
          encoded.kwargs,
          environmentId ?? undefined
        )
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Review the method arguments.')
    }
  }
  return (
    <article className="sy-panel sy-stack">
      {!method.readonly && write.reviewPanel}
      <div className="sy-section-heading">
        <h3 className={action ? undefined : 'sy-method-name'}>{action?.label ?? name}</h3>
        <Badge>{method.readonly ? 'Read' : method.payable ? 'Payable write' : 'Write'}</Badge>
      </div>
      {action && (
        <>
          <p>{action.description}</p>
          <p className="sy-caption">
            Publisher-labelled action · {name} · Permissions are enforced by the contract.
          </p>
        </>
      )}
      <RuntimeArguments
        method={method}
        values={values}
        onChange={(field, entered) => setValues((current) => ({ ...current, [field]: entered }))}
        disabled={busy}
        labels={action?.inputs}
      />
      {method.payable && !method.readonly && (
        <Field
          label="GEN transferred to the contract"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          inputMode="decimal"
          disabled={busy}
          hint="Separate from the protocol fee deposit and wallet gas. Enter 0 for no transferred value."
        />
      )}
      {!method.readonly && !NETWORKS[network].writeEnabled ? (
        <Notice title="Contract writes are disabled">{NETWORKS[network].unavailableReason}</Notice>
      ) : !method.readonly && !isConnected ? (
        <ConnectButton chainStatus="none" />
      ) : (
        <Button
          variant={method.readonly ? 'secondary' : 'primary'}
          onClick={execute}
          disabled={busy}
        >
          {busy
            ? method.readonly
              ? 'Reading…'
              : 'Preparing or tracking…'
            : method.readonly
              ? (action?.label ?? 'Read current value')
              : action
                ? `Review ${action.label}`
                : 'Review write'}
        </Button>
      )}
      {(error || (method.readonly ? read.error : write.error)) && (
        <Notice title="Action could not complete" error>
          {error ?? (method.readonly ? read.error : write.error)}
        </Notice>
      )}
      {method.readonly && read.result !== null && (
        <div className="sy-read-result">
          <p className="sy-caption">
            Result from the last requested arguments. This is not a live subscription.
          </p>
          <pre>
            {read.result.length <= 65_536
              ? read.result
              : `${read.result.slice(0, 65_536)}\n[Display truncated at 65,536 characters]`}
          </pre>
          <Button
            variant="quiet"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(read.result!)
                setError(null)
              } catch {
                setError('Clipboard access is unavailable. Select the result text to copy it.')
              }
            }}
          >
            Copy full result
          </Button>
        </div>
      )}
      {!method.readonly && write.transaction && (
        <TransactionStatus transaction={write.transaction} />
      )}
    </article>
  )
}

export default function ContractExperience({
  address,
  networkId,
  expectedEnvironmentId,
  releaseContext
}: {
  address: string
  networkId: NetworkId
  expectedEnvironmentId?: string
  releaseContext?: { workspaceId: string; releaseId: string }
}) {
  const router = useRouter()
  const { authenticated } = useAuth()
  const [schema, setSchema] = useState<RuntimeSchema | null>(null)
  const [environmentId, setEnvironmentId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [revision, refresh] = useState(0)
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(20)
  const [source, setSource] = useState('')
  const [sourceEvidence, setSourceEvidence] = useState<SourceEvidence | null>(null)
  const [sourceError, setSourceError] = useState<string | null>(null)
  const [deployment, setDeployment] = useState('')
  const [matching, setMatching] = useState(false)
  const [matched, setMatched] = useState<{ source: string; transaction: string } | null>(null)
  const sourceRevision = useRef(0)

  useEffect(() => {
    const controller = new AbortController()
    setSchema(null)
    setEnvironmentId(null)
    setError(null)
    setLoading(true)
    if (!isAddress(address)) {
      setError('Enter a valid contract address. No RPC request was made.')
      setLoading(false)
      return () => controller.abort()
    }
    const blocker = contractReadBlocker(NETWORKS[networkId])
    if (blocker) {
      setError(blocker)
      setLoading(false)
      return () => controller.abort()
    }
    void (async () => {
      try {
        const capabilities = await verifyNetwork(networkId, controller.signal)
        const identity = await readEnvironmentIdentity(networkId, capabilities, controller.signal)
        if (expectedEnvironmentId && identity !== expectedEnvironmentId)
          throw new Error(
            'This recorded deployment belongs to a different environment identity. The environment may have reset. No contract action has been loaded for the replacement environment.'
          )
        const result = checkedRuntimeSchema(
          await (await createReadClient(networkId)).getContractSchema(checkedAddress(address))
        )
        if (!controller.signal.aborted) {
          setEnvironmentId(identity)
          setSchema(result)
        }
      } catch (cause) {
        if (!controller.signal.aborted)
          setError(
            cause instanceof Error ? cause.message : 'The runtime schema could not be loaded.'
          )
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    })()
    return () => controller.abort()
  }, [address, networkId, expectedEnvironmentId, revision])

  useEffect(() => {
    const controller = new AbortController()
    if (!isAddress(address)) return () => controller.abort()
    const cached = expectedEnvironmentId ? null : readCachedSource(networkId, address)
    if (cached && sourceRevision.current === 0) setSource(cached)
    void (async () => {
      try {
        const response = await fetch(
          `/api/verify?address=${encodeURIComponent(address)}&network=${networkId}${expectedEnvironmentId ? '&environmentId=' + encodeURIComponent(expectedEnvironmentId) : ''}`,
          { signal: controller.signal, cache: 'no-store' }
        )
        const data = await response.json()
        if (!response.ok) throw new Error(data.error ?? 'Recorded source is unavailable.')
        if (controller.signal.aborted) return
        const recorded =
          typeof data.source === 'string' &&
          new TextEncoder().encode(data.source).byteLength <= 131_072
            ? data.source
            : null
        setSourceEvidence({
          source: recorded,
          verified: data.verified === true,
          deployer:
            typeof data.deployer === 'string' && isAddress(data.deployer) ? data.deployer : null,
          sourceHash: data.sourceHash,
          environmentId: data.environmentId,
          evidence: data.evidence
        })
        if (recorded && sourceRevision.current === 0) setSource(recorded)
      } catch (cause) {
        if (!controller.signal.aborted)
          setSourceError(cause instanceof Error ? cause.message : 'Recorded source is unavailable.')
      }
    })()
    return () => controller.abort()
  }, [address, networkId, expectedEnvironmentId])

  const match = async () => {
    if (!authenticated || matching) return
    if (!source || new TextEncoder().encode(source).byteLength > 131_072) {
      setSourceError('Provide source up to 128 KiB.')
      return
    }
    setMatching(true)
    setSourceError(null)
    setMatched(null)
    try {
      const response = await fetch('/api/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          address,
          network: networkId,
          source,
          ...(deployment.trim() ? { deployTx: deployment.trim() } : {})
        })
      })
      const data = await response.json()
      if (!response.ok || data.verified !== true)
        throw new Error(data.error ?? 'No exact source match was established.')
      setMatched({ source, transaction: deployment.trim() })
    } catch (cause) {
      setSourceError(cause instanceof Error ? cause.message : 'Source matching is unavailable.')
    } finally {
      setMatching(false)
    }
  }
  const copyToBuild = () => {
    const store = useDeployStore.getState()
    store.setContractSource(source)
    store.setSelectedNetwork(networkId)
    try {
      store.setParsedContract(parseContract(source))
    } catch {
      store.setParsedContract(null)
    }
    router.push('/deploy')
  }
  const entries = Object.entries(schema?.methods ?? {}).filter(([name]) =>
    name.toLowerCase().includes(query.toLowerCase())
  )
  const methods = (readonly: boolean) => {
    const filtered = entries.filter(([, method]) => method.readonly === readonly)
    return (
      <div className="sy-stack">
        {!filtered.length ? (
          <EmptyState
            title={
              query
                ? 'No matching methods'
                : readonly
                  ? 'No public read methods'
                  : 'No public write methods'
            }
          >
            This describes the current runtime schema for the selected contract and environment.
          </EmptyState>
        ) : (
          filtered
            .slice(0, limit)
            .map(([name, method]) => (
              <MethodCard
                key={`${networkId}:${address}:${name}`}
                address={address}
                network={networkId}
                name={name}
                method={method}
                environmentId={environmentId}
              />
            ))
        )}
        {filtered.length > limit && (
          <Button variant="secondary" onClick={() => setLimit((value) => value + 20)}>
            Show 20 more methods
          </Button>
        )}
      </div>
    )
  }
  const sourcePanel = (
    <div className="sy-panel sy-stack">
      <div>
        <p className="sy-eyebrow">SOURCE / PROVENANCE</p>
        <h2>Know which bytes you have.</h2>
      </div>
      <p className="sy-caption">
        Recorded source belongs to a specific confirmed deployment. It does not establish the
        current state, universal identity, or an independent security audit. Cached and pasted
        source are editable references; method forms always come from the current runtime.
      </p>
      {sourceEvidence?.source && (
        <Notice
          title={
            sourceEvidence.verified
              ? 'Recorded deployment bytes matched'
              : 'Original deployment source recorded'
          }
        >
          <p className="sy-break">Source hash: {sourceEvidence.sourceHash ?? 'Unavailable'}</p>
          <p className="sy-break">Environment: {sourceEvidence.environmentId ?? 'Unavailable'}</p>
          {sourceEvidence.deployer && (
            <p>
              Receipt sender:{' '}
              <Link className="sy-text-link" href={`/builders/${sourceEvidence.deployer}`}>
                {short(sourceEvidence.deployer)}
              </Link>
            </p>
          )}
        </Notice>
      )}
      <div className="sy-field">
        <label htmlFor="contract-reference-source">Source reference</label>
        <textarea
          id="contract-reference-source"
          className="sy-code-input"
          rows={18}
          value={source}
          maxLength={131_072}
          spellCheck={false}
          onChange={(event) => {
            sourceRevision.current++
            setSource(event.target.value)
            setMatched(null)
          }}
        />
        <p>128 KiB maximum. Editing this field does not change the deployed contract.</p>
      </div>
      <Field
        label="Deployment transaction ID"
        value={deployment}
        onChange={(event) => setDeployment(event.target.value)}
        maxLength={66}
        hint="Required for a deployment not yet recorded in Shipyard. A stored deployment may be used when this is blank."
      />
      <SignInButton />
      <div className="sy-inline-actions">
        <Button
          disabled={!authenticated || !source || matching || networkId === 'localnet'}
          onClick={match}
        >
          {matching ? 'Checking deployment evidence…' : 'Match exact source bytes'}
        </Button>
        <Button variant="secondary" onClick={copyToBuild} disabled={!source}>
          Copy source to Build
        </Button>
      </div>
      {matched?.source === source && matched.transaction === deployment.trim() && (
        <Notice title="Exact source identity matched">
          The submitted bytes match the recorded deployment source. This does not certify current
          behavior or security.
        </Notice>
      )}
      {sourceError && (
        <Notice title="Source evidence unavailable" error>
          {sourceError}
        </Notice>
      )}
    </div>
  )

  return (
    <div className="sy-stack">
      <ApplicationOverview
        address={address}
        network={networkId}
        environmentId={environmentId}
        schema={schema}
        releaseContext={releaseContext}
        renderAction={(action, method) => (
          <MethodCard
            key={`${networkId}:${address}:${action.method}:application`}
            address={address}
            network={networkId}
            name={action.method}
            method={method}
            action={action}
            environmentId={environmentId}
          />
        )}
      />
      <div className="sy-contract-address sy-panel">
        <div>
          <p className="sy-eyebrow">CONTRACT ADDRESS</p>
          <p className="sy-break">{address}</p>
          <span className="sy-caption">{NETWORKS[networkId].name}</span>
        </div>
        <div className="sy-inline-actions">
          <Button
            variant="quiet"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(address)
              } catch {
                setError('Clipboard access is unavailable. Select the address to copy it.')
              }
            }}
          >
            Copy address
          </Button>
          <Button
            variant="quiet"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  `${location.origin}/interact/${address}?network=${networkId}`
                )
              } catch {
                setError('Clipboard access is unavailable. Copy the URL from your address bar.')
              }
            }}
          >
            Copy link
          </Button>
          <Button
            variant="secondary"
            onClick={() => refresh((value) => value + 1)}
            disabled={loading || !isAddress(address)}
          >
            Refresh schema
          </Button>
        </div>
      </div>
      {loading && <Skeleton label="Loading current runtime schema" />}
      {isProbeDeployment(networkId) && finalizedProbeAddress(networkId)?.toLowerCase() === address.toLowerCase() && (
        <FinalizedProbeRead key={networkId} network={networkId} address={finalizedProbeAddress(networkId)!} />
      )}
      {error && (
        <Notice title="Current contract schema unavailable" error>
          {error}
        </Notice>
      )}
      {schema && <h2>Advanced contract methods</h2>}
      {schema && (
        <Field
          label="Find a public method"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setLimit(20)
          }}
          placeholder="Method name"
        />
      )}
      {schema ? (
        <Tabs
          label="Contract workspace"
          items={[
            {
              id: 'read',
              title: `Read (${Object.values(schema.methods).filter((method) => method.readonly).length})`,
              content: methods(true)
            },
            {
              id: 'write',
              title: `Write (${Object.values(schema.methods).filter((method) => !method.readonly).length})`,
              content: methods(false)
            },
            { id: 'source', title: 'Source evidence', content: sourcePanel }
          ]}
        />
      ) : (
        isAddress(address) && sourcePanel
      )}
    </div>
  )
}
