'use client'

import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { takeReviewCapability } from '@/lib/handoff/review-capability'
import { useConnection } from 'wagmi'
import { ConnectButton } from '@/components/wallet/ConnectButton'
import { decodeSharedSource } from '@/lib/genlayer/shared-source'
import AppPage from '@/components/layout/AppPage'
import { Badge, Button, Field, Notice, Skeleton } from '@/components/ui/Foundation'
import { stringifyResult } from '@/lib/genlayer/serialization'
import { parseContract, validateContract } from '@/lib/genlayer/parser'
import { coerceArgs } from '@/hooks/useDeploy'
import { deployContract } from '@/lib/genlayer/deploy'
import { track } from '@/lib/analytics'
import { executeTransaction } from '@/lib/genlayer/transactions'
import { asWalletProvider } from '@/lib/genlayer/provider'
import { defaultArgument, checkJson } from '@/lib/genlayer/arguments'
import { useTransactionReview } from '@/hooks/useTransactionReview'
import { parseEther, formatEther } from 'viem'
import type { CalldataEncodable } from 'genlayer-js/types'
import { useAuth } from '@/components/providers/SiweAuthProvider'
import { NETWORKS, getNetwork, isNetworkId } from '@/lib/genlayer/networks'
import {
  HANDOFF_VERSION,
  encodeEnvelope,
  isLoopbackCallback,
  isValidState,
  type HandoffAction,
  type HandoffEnvelope,
  type HandoffErrorCode
} from '@/lib/handoff/protocol'
import type { NetworkId, ParsedContract } from '@/types'

// ─── Handoff page (SPEC.md §12) ────────────────────────────────────────────────
// A CLI agent opens this prefilled URL; the user approves a real wallet popup with
// their own wallet; the result is returned to the CLI via a 127.0.0.1 loopback
// callback or the relay endpoint. The agent never holds a key and never signs.
//
// Hard rule: NEVER auto-fire the wallet action on load. We prefill + present; the
// human clicks Deploy/Execute/Verify. Only the *return* to the CLI is automatic.

type Transport = { kind: 'loopback'; callback: string } | { kind: 'relay' } | { kind: 'manual' }

type Intent =
  | { ok: false; reason: string }
  | {
      ok: true
      action: HandoffAction
      network: NetworkId
      expectedEnvironmentId?: string
      state: string
      transport: Transport
      // deploy
      source?: string
      parsed?: ParsedContract
      initialArgs?: Record<string, string>
      // write
      address?: string
      method?: string
      writeArgs?: CalldataEncodable[]
      writeValue?: bigint
      // verify
      deployTx?: string
    }

function decodeLZ(raw: string | null): string | null {
  if (!raw) return null
  try {
    return decodeSharedSource(raw) || null
  } catch {
    return null
  }
}

function classifyError(e: unknown): { code: HandoffErrorCode; message: string } {
  const message = e instanceof Error ? e.message : String(e)
  const lower = message.toLowerCase()
  const code = (e as { code?: number })?.code
  if (
    code === 4001 ||
    lower.includes('reject') ||
    lower.includes('denied') ||
    lower.includes('user refused')
  )
    return { code: 'user_rejected', message }
  if (lower.includes('insufficient') || lower.includes('enough funds'))
    return { code: 'insufficient_funds', message }
  return { code: 'tx_failed', message }
}

// ─── Param parsing + validation (no side effects) ───────────────────────────────

function useIntent(sp: URLSearchParams): Intent {
  return useMemo<Intent>(() => {
    const actionParam = sp.get('action')
    if (actionParam !== 'deploy' && actionParam !== 'write' && actionParam !== 'verify')
      return {
        ok: false,
        reason: 'Missing or invalid "action" (expected deploy, write, or verify).'
      }
    const action = actionParam as HandoffAction

    const network = sp.get('network')
    if (!network || !isNetworkId(network))
      return {
        ok: false,
        reason: `Missing or unknown "network". Expected one of: ${Object.keys(NETWORKS).join(', ')}.`
      }

    if (action !== 'verify' && !NETWORKS[network as NetworkId].writeEnabled)
      return {
        ok: false,
        reason: NETWORKS[network as NetworkId].unavailableReason ?? 'New transactions are disabled.'
      }

    const state = sp.get('state')
    if (!isValidState(state)) return { ok: false, reason: 'Missing or invalid "state" token.' }

    // Transport: relay=1, else a validated loopback callback, else manual paste.
    let transport: Transport
    if (sp.get('relay') === '1') {
      transport = { kind: 'relay' }
    } else {
      const callback = sp.get('callback')
      if (callback) {
        // SECURITY (§12.4 #2): only loopback callbacks are allowed.
        if (!isLoopbackCallback(callback))
          return {
            ok: false,
            reason:
              'Refusing a non-loopback "callback". Only http://127.0.0.1, [::1], or localhost are allowed.'
          }
        transport = { kind: 'loopback', callback }
      } else {
        transport = { kind: 'manual' }
      }
    }

    const expectedEnvironmentId = sp.get('environmentId') ?? undefined
    if (
      expectedEnvironmentId &&
      !new RegExp(`^${network}:0x[0-9a-f]{64}$`).test(expectedEnvironmentId)
    )
      return { ok: false, reason: 'This handoff has an invalid environment identity.' }
    const base = {
      ok: true as const,
      action,
      network: network as NetworkId,
      state,
      transport,
      expectedEnvironmentId
    }

    if (action === 'deploy') {
      const source = decodeLZ(sp.get('source'))
      if (!source)
        return { ok: false, reason: 'Deploy handoff requires a valid "source" (LZString-encoded).' }
      if (!validateContract(source).valid)
        return { ok: false, reason: 'The provided contract source failed validation.' }
      const parsed = parseContract(source)
      // Initial args: parsed defaults, overridden by any provided "args" object.
      const initialArgs: Record<string, string> = {}
      for (const p of parsed.constructorParams) {
        if (p.defaultValue !== undefined) initialArgs[p.name] = defaultArgument(p)
      }
      const argsRaw = decodeLZ(sp.get('args'))
      if (argsRaw) {
        try {
          const obj = JSON.parse(argsRaw)
          if (obj && typeof obj === 'object')
            for (const [k, v] of Object.entries(obj)) initialArgs[k] = String(v)
        } catch {
          return { ok: false, reason: 'Deploy "args" is not valid JSON.' }
        }
      }
      return { ...base, source, parsed, initialArgs }
    }

    if (action === 'write') {
      const address = sp.get('address')
      const method = sp.get('method')
      if (!address) return { ok: false, reason: 'Write handoff requires "address".' }
      if (!method) return { ok: false, reason: 'Write handoff requires "method".' }
      let writeArgs: CalldataEncodable[] = []
      const argsRaw = sp.get('args')
      if (argsRaw) {
        try {
          const arr = JSON.parse(argsRaw)
          if (!Array.isArray(arr))
            return { ok: false, reason: 'Write "args" must be a JSON array.' }
          writeArgs = arr.map(checkJson)
        } catch {
          return { ok: false, reason: 'Write "args" is not valid JSON.' }
        }
      }
      let writeValue = 0n
      try {
        writeValue = parseEther(sp.get('value') ?? '0')
        if (writeValue < 0n) throw new Error('negative')
      } catch {
        return { ok: false, reason: 'Write value must be a non-negative GEN amount.' }
      }
      return { ...base, address, method, writeArgs, writeValue }
    }

    // verify
    const address = sp.get('address')
    const source = decodeLZ(sp.get('source'))
    if (!address) return { ok: false, reason: 'Verify handoff requires "address".' }
    if (!source)
      return { ok: false, reason: 'Verify handoff requires a valid "source" (LZString-encoded).' }
    if (!validateContract(source).valid)
      return { ok: false, reason: 'The provided contract source failed validation.' }
    return { ...base, address, source, deployTx: sp.get('deployTx') ?? undefined }
  }, [sp])
}

// ─── Inner component ────────────────────────────────────────────────────────────

type Registration = { id: string; token: string; expiresAt: number }
function HandoffInner({
  parameters,
  registration
}: {
  parameters: URLSearchParams
  registration?: Registration
}) {
  const intent = useIntent(parameters)
  const claimTicket = useRef<string | null>(null)
  const { address, isConnected, connector } = useConnection()
  const review = useTransactionReview()
  const { authenticated, signIn } = useAuth()

  const [status, setStatus] = useState<'config' | 'working' | 'done'>('config')
  const [logs, setLogs] = useState<string[]>([])
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [manualPayload, setManualPayload] = useState<string | null>(null)

  // Editable inputs (prefilled from the intent; the human reviews before signing).
  const [deployArgs, setDeployArgs] = useState<Record<string, string>>(() =>
    intent.ok && intent.action === 'deploy' ? (intent.initialArgs ?? {}) : {}
  )
  const [deployTx, setDeployTx] = useState(() =>
    intent.ok && intent.action === 'verify' ? (intent.deployTx ?? '') : ''
  )

  if (!intent.ok) {
    return (
      <Shell>
        <Notice title="Invalid handoff request" error>
          {intent.reason}
        </Notice>
      </Shell>
    )
  }

  const { action, network, state, transport } = intent
  const net = getNetwork(network)
  const sharedChainId = network === 'testnet-bradbury' || network === 'testnet-clarke'

  // Return the result to the CLI per the chosen transport (§12.3).
  async function returnResult(env: HandoffEnvelope) {
    const payload = encodeEnvelope(env)
    if (registration) {
      if (claimTicket.current) {
        try {
          await registeredOperation({
            operation: 'complete',
            id: registration.id,
            token: claimTicket.current,
            payload
          })
        } catch (cause) {
          setErrorMsg(
            cause instanceof Error
              ? cause.message
              : 'The registered receipt could not be stored. Preserve the manual result.'
          )
          setManualPayload(payload)
          setStatus('done')
          return
        }
      } else {
        setManualPayload(payload)
        setStatus('done')
        return
      }
      if (transport.kind !== 'loopback') {
        setManualPayload(payload)
        setStatus('done')
        return
      }
    }
    if (transport.kind === 'loopback') {
      const sep = transport.callback.includes('?') ? '&' : '?'
      // The validated callback is an external loopback listener, not an app route.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`${transport.callback}${sep}payload=${encodeURIComponent(payload)}`)
      return
    }
    if (transport.kind === 'relay') {
      try {
        const res = await fetch('/api/handoff/result', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state, payload })
        })
        if (!res.ok) {
          const d = await res.json().catch(() => ({}))
          throw new Error(d.error ?? `Relay failed (${res.status}).`)
        }
        setStatus('done')
        return
      } catch (e) {
        // Relay unavailable: degrade to manual paste so the result is never lost.
        setErrorMsg(e instanceof Error ? e.message : 'Relay failed.')
        setManualPayload(payload)
        setStatus('done')
        return
      }
    }
    // manual
    setManualPayload(payload)
    setStatus('done')
  }

  async function claimRequest() {
    if (!registration) return
    if (Date.now() >= registration.expiresAt)
      throw new Error('This handoff request expired. Ask the caller to prepare a new request.')
    const result = await registeredOperation({
      operation: 'claim',
      id: registration.id,
      token: registration.token
    })
    claimTicket.current = result.ticket
  }

  function fail(e: unknown) {
    const { code, message } = classifyError(e)
    setErrorMsg(message)
    void returnResult({ v: HANDOFF_VERSION, state, action, ok: false, error: { code, message } })
  }

  // ── Deploy ──
  async function runDeploy() {
    if (!intent.ok || intent.action !== 'deploy' || !address || !connector) return
    setStatus('working')
    setErrorMsg(null)
    setLogs([])
    try {
      await claimRequest()
      const provider = asWalletProvider(await connector.getProvider())
      const argsForDeploy = coerceArgs(deployArgs, intent.parsed!.constructorParams)
      const contractName = intent.parsed!.className
      // Mirror the web deploy flow's analytics so CLI/agent (handoff) deploys also
      // appear in the dashboard's activity stages: contract_loaded → started →
      // succeeded. track() uses sendBeacon, so it survives the returnResult navigation.
      track('contract_loaded', { method: 'handoff', contract_name: contractName })
      track('deployment_started', {
        network,
        contract_name: contractName,
        has_constructor_args: Object.keys(deployArgs).length > 0
      })
      const result = await deployContract({
        contractSource: intent.source!,
        constructorArgs: argsForDeploy,
        networkId: network,
        expectedEnvironmentId: intent.expectedEnvironmentId,
        address,
        provider,
        reviewQuote: review.reviewQuote,
        signal: review.getSignal(),
        onLog: (l) => setLogs((prev) => [...prev, `${l.level}: ${l.message}`])
      })
      // Mirror the app: fire-and-forget registry record so the contract is discoverable.
      // keepalive: the loopback transport navigates away immediately in returnResult(),
      // which would otherwise cancel this in-flight request before it reaches the server.
      if (result.contractAddress) {
        fetch('/api/registry/record', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            address: result.contractAddress,
            network,
            deployTx: result.transactionHash
          }),
          keepalive: true
        }).catch(() => {})
      }
      track(result.outcome === 'finalized' ? 'deployment_succeeded' : 'deployment_pending', {
        network,
        contract_name: contractName,
        contract_address: result.contractAddress
      })
      await returnResult({
        v: HANDOFF_VERSION,
        state,
        action,
        ok: true,
        result: {
          contractAddress: result.contractAddress,
          txHash: result.transactionHash,
          network,
          contractName: intent.parsed!.className,
          pending: result.outcome !== 'finalized',
          outcome: result.outcome
        }
      })
    } catch (e) {
      track('deployment_failed', {
        network,
        contract_name: intent.parsed!.className,
        error: e instanceof Error ? e.message : String(e)
      })
      fail(e)
      setStatus('done')
    }
  }

  // ── Write ──
  async function runWrite() {
    if (!intent.ok || intent.action !== 'write' || !address || !connector) return
    setStatus('working')
    setErrorMsg(null)
    try {
      await claimRequest()
      const provider = asWalletProvider(await connector.getProvider())
      const result = await executeTransaction(
        {
          kind: 'write',
          expectedEnvironmentId: intent.expectedEnvironmentId,
          networkId: network,
          account: address,
          address: intent.address!,
          method: intent.method!,
          args: intent.writeArgs ?? [],
          value: intent.writeValue ?? 0n
        },
        {
          provider,
          reviewQuote: review.reviewQuote,
          signal: review.getSignal(),
          onUpdate: (update) =>
            setLogs((previous) => [...previous, update.phase + ': ' + update.hash])
        }
      )
      await returnResult({
        v: HANDOFF_VERSION,
        state,
        action,
        ok: result.phase !== 'failed' && result.phase !== 'cancelled',
        ...(result.phase === 'failed' || result.phase === 'cancelled'
          ? {
              error: {
                code: 'tx_failed' as const,
                message: `${result.error ?? result.phase} Transaction: ${result.hash}`
              }
            }
          : {}),
        result: {
          txHash: result.hash,
          network,
          outcome: result.successful
            ? 'finalized'
            : result.phase === 'failed' || result.phase === 'cancelled'
              ? 'failed'
              : 'pending'
        }
      })
    } catch (e) {
      fail(e)
      setStatus('done')
    }
  }

  // ── Verify (SIWE sign-in if needed, then POST /api/verify) ──
  async function runVerify() {
    if (!intent.ok || intent.action !== 'verify') return
    setStatus('working')
    setErrorMsg(null)
    try {
      await claimRequest()
      // Ensure a SIWE session. signIn() swallows errors, so confirm via the session.
      if (!authenticated) {
        await signIn()
        const s = await fetch('/api/auth/session')
          .then((r) => r.json())
          .catch(() => ({}))
        if (!s?.address) {
          const message = 'Sign-in was not completed.'
          setErrorMsg(message)
          await returnResult({
            v: HANDOFF_VERSION,
            state,
            action,
            ok: false,
            error: { code: 'not_authenticated', message }
          })
          setStatus('done')
          return
        }
      }
      const res = await fetch('/api/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          address: intent.address,
          network,
          source: intent.source,
          environmentId: intent.expectedEnvironmentId,
          deployTx: deployTx.trim() || undefined
        })
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error ?? 'Verification failed.')
      await returnResult({
        v: HANDOFF_VERSION,
        state,
        action,
        ok: true,
        result: { verified: !!d.verified, attributed: !!d.attributed }
      })
    } catch (e) {
      // A failed POST here is a verification failure, not a tx failure.
      const message = e instanceof Error ? e.message : 'Verification failed.'
      setErrorMsg(message)
      await returnResult({
        v: HANDOFF_VERSION,
        state,
        action,
        ok: false,
        error: { code: 'validation', message }
      })
      setStatus('done')
    }
  }

  const label =
    action === 'deploy'
      ? 'Review deployment'
      : action === 'write'
        ? 'Review contract write'
        : 'Sign in and match source'
  if (status === 'done')
    return (
      <Shell>
        <section className="sy-panel sy-stack">
          <h2>
            {errorMsg ? 'Result returned with an error' : 'Return to your command-line session'}
          </h2>
          {errorMsg && (
            <Notice title="Handoff observation" error>
              {errorMsg}
            </Notice>
          )}
          {transport.kind === 'relay' && !manualPayload && (
            <p>The result was sent through the relay. You can return to the calling application.</p>
          )}
          {manualPayload && (
            <div className="sy-field">
              <label htmlFor="handoff-result">Manual result envelope</label>
              <textarea
                id="handoff-result"
                className="sy-code-input"
                readOnly
                value={manualPayload}
                rows={6}
                onFocus={(event) => event.currentTarget.select()}
              />
              <p>
                Automatic return was unavailable. Copy this result into the calling application. It
                may describe a pending transaction rather than a finalized success.
              </p>
            </div>
          )}
        </section>
      </Shell>
    )
  return (
    <Shell>
      {review.reviewPanel}
      <section className="sy-panel sy-stack">
        <div className="sy-section-heading">
          <h2>{label}</h2>
          <Badge>{net.name}</Badge>
        </div>
        <dl className="sy-facts">
          <div>
            <dt>Environment</dt>
            <dd>
              {net.name} ({network})
            </dd>
          </div>
          <div>
            <dt>Request</dt>
            <dd>
              {action === 'verify'
                ? 'Off-chain source evidence check with wallet sign-in'
                : 'Onchain transaction with separate protocol fee review'}
            </dd>
          </div>
          {intent.address && (
            <div>
              <dt>Contract</dt>
              <dd className="sy-break">{intent.address}</dd>
            </div>
          )}
          {intent.method && (
            <div>
              <dt>Method</dt>
              <dd>{intent.method}</dd>
            </div>
          )}
          {action === 'deploy' && (
            <div>
              <dt>Contract class</dt>
              <dd>{intent.parsed!.className}</dd>
            </div>
          )}
          {action === 'write' && (
            <div>
              <dt>GEN transferred</dt>
              <dd>
                {formatEther(intent.writeValue ?? 0n)} GEN, separate from protocol fees and wallet
                gas
              </dd>
            </div>
          )}
        </dl>
        {sharedChainId && action !== 'verify' && (
          <Notice title="Confirm the consensus deployment">
            Clarke and Bradbury share chain ID {net.chainId}. The selected environment and consensus
            identity must match your intent before signing.
          </Notice>
        )}
        {action === 'deploy' && (
          <>
            <Notice title="Constructor assistance">
              These starting values come from the offline source outline. The runtime schema and
              argument types are checked again before any fee review or submission.
            </Notice>
            {intent.parsed!.constructorParams.map((parameter) => (
              <Field
                key={parameter.name}
                label={`${parameter.name} (${parameter.rawType ?? parameter.type})`}
                value={deployArgs[parameter.name] ?? ''}
                onChange={(event) =>
                  setDeployArgs((values) => ({ ...values, [parameter.name]: event.target.value }))
                }
                maxLength={32768}
              />
            ))}
          </>
        )}
        {action === 'write' && (
          <div>
            <h3>Requested arguments</h3>
            <pre className="sy-source-preview">{stringifyResult(intent.writeArgs ?? [], 2)}</pre>
            <p className="sy-caption">
              Arguments are checked against the deployed method schema. This request does not grant
              the caller ongoing wallet authority.
            </p>
          </div>
        )}
        {intent.source && (
          <details>
            <summary>Inspect the exact source supplied by the caller</summary>
            <pre className="sy-source-preview">
              <code>{intent.source}</code>
            </pre>
          </details>
        )}
        {action === 'verify' && (
          <Field
            label="Deployment transaction ID"
            value={deployTx}
            onChange={(event) => setDeployTx(event.target.value)}
            maxLength={66}
            hint="Provide the deployment identity if Shipyard has no confirmed record yet. Matching source does not certify security or current behavior."
          />
        )}
        {!isConnected ? (
          <ConnectButton chainStatus="none" />
        ) : (
          <Button
            disabled={status === 'working'}
            onClick={action === 'deploy' ? runDeploy : action === 'write' ? runWrite : runVerify}
          >
            {status === 'working' ? 'Preparing or tracking the request…' : label}
          </Button>
        )}
        {errorMsg && (
          <Notice title="Request could not complete" error>
            {errorMsg}
          </Notice>
        )}
        {logs.length > 0 && (
          <details>
            <summary>Inspect action observations</summary>
            <ol className="sy-action-observations">
              {logs.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ol>
          </details>
        )}
      </section>
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <AppPage
      eyebrow="WALLET / HANDOFF"
      title={
        <>
          Review the <em>request.</em>
        </>
      }
      description="A calling application prepared this action. Inspect its target, source, and arguments before authorizing your own wallet. No action runs automatically."
    >
      <div className="sy-handoff-content">{children}</div>
    </AppPage>
  )
}

export default function HandoffPage() {
  return (
    <Suspense
      fallback={
        <Shell>
          <Skeleton label="Loading the handoff request" />
        </Shell>
      }
    >
      <HandoffLoader />
    </Suspense>
  )
}

async function registeredOperation(body: Record<string, unknown>) {
  const response = await fetch('/api/handoff/requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store'
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'The registered handoff is unavailable.')
  return data
}

function HandoffLoader() {
  const search = useSearchParams()
  const requestId = search.get('request')
  const [loaded, setLoaded] = useState<{
    parameters: URLSearchParams
    registration: Registration
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const capability = useRef<{ id: string; token: string } | null>(null)
  useEffect(() => {
    if (!requestId) return
    let current = true
    setLoaded(null)
    setError(null)
    const storageKey = `shipyard:handoff-review:${requestId}`
    const fragment = takeReviewCapability(window.location.href)
    if (fragment.present) capability.current = null
    if (fragment.token) capability.current = { id: requestId, token: fragment.token }
    try {
      // Remove legacy persisted capabilities without restoring them.
      sessionStorage.removeItem(storageKey)
    } catch {
      /* Storage denial cannot affect this in-memory review. */
    }
    if (window.location.pathname + window.location.search + window.location.hash !== fragment.cleanUrl) {
      try { window.history.replaceState(window.history.state, '', fragment.cleanUrl) }
      catch {
        capability.current = null
        setError('The private review link could not be cleared. Close this page and retry the original link.')
        return
      }
    }
    const token = capability.current?.id === requestId ? capability.current.token : null
    if (!token) {
      setError(
        'The private review capability is missing. Reopen the exact review link supplied by the caller; refreshing this page does not restore it.'
      )
      return
    }
    void registeredOperation({ operation: 'review', id: requestId, token })
      .then((record) => {
        if (!current) return
        const parameters = new URLSearchParams(record.parameters)
        parameters.set('state', requestId)
        // Registered results use the capability-bound relay, with optional loopback delivery.
        if (!parameters.has('callback')) parameters.set('relay', '1')
        setLoaded({
          parameters,
          registration: { id: requestId, token: token!, expiresAt: record.expiresAt }
        })
      })
      .catch((cause) => {
        if (current)
          setError(cause instanceof Error ? cause.message : 'The request could not be loaded.')
      })
    return () => {
      current = false
    }
  }, [requestId])
  if (!requestId) return <HandoffInner parameters={new URLSearchParams(search.toString())} />
  if (error)
    return (
      <Shell>
        <Notice title="Registered request unavailable" error>
          {error}
        </Notice>
        <p>
          Do not repeat a transaction until the caller has checked its submitted identity. A missing
          relay receipt does not prove that no transaction was sent.
        </p>
      </Shell>
    )
  if (!loaded)
    return (
      <Shell>
        <Skeleton label="Loading the registered handoff request" />
      </Shell>
    )
  return <HandoffInner key={requestId} {...loaded} />
}
