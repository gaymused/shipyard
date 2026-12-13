'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { track } from '@/lib/analytics'
import { useDeployStore } from '@/hooks/useDeployStore'
import { parseContract, validateContract } from '@/lib/genlayer/parser'
import { validateRuntimeSource, type RuntimeValidation } from '@/lib/genlayer/validation'
import { AI_MODELS, DEFAULT_MODEL_ID, getModel } from '@/lib/ai/models'
import { useAuth } from '@/components/providers/SiweAuthProvider'
import SignInButton from '@/components/auth/SignInButton'
import { Badge, Button, Notice, Tabs } from '@/components/ui/Foundation'

const Editor = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
  loading: () => <p role="status">Loading the code editor…</p>
})
const subscribeTheme = (listener: () => void) => {
  window.addEventListener('shipyard:appearance-changed', listener)
  return () => window.removeEventListener('shipyard:appearance-changed', listener)
}
const themeSnapshot = () =>
  document.documentElement.dataset.theme === 'dark' ? 'vs-dark' : 'light'
const MAX_BYTES = 131_072
type Draft = {
  contract: string
  tests: string
  validation?: RuntimeValidation
  remaining?: number
  model?: string
}

function download(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function SourceWorkspace() {
  const {
    contractSource,
    parsedContract,
    selectedNetwork,
    setContractSource,
    setParsedContract,
    setRuntimeCheck,
    resetConstructorArgs
  } = useDeployStore()
  const { authenticated } = useAuth()
  const theme = useSyncExternalStore(subscribeTheme, themeSnapshot, () => 'light')
  const [error, setError] = useState<string | null>(null)
  const [advanced, setAdvanced] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [description, setDescription] = useState('')
  const [modelId, setModelId] = useState(DEFAULT_MODEL_ID)
  const [generating, setGenerating] = useState(false)
  const [generationError, setGenerationError] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [checking, setChecking] = useState(false)
  const [checked, setChecked] = useState<{
    source: string
    network: string
    result: RuntimeValidation
  } | null>(null)
  const request = useRef<AbortController | null>(null)
  const checkId = useRef(0)
  const input = useRef<HTMLInputElement>(null)
  useEffect(
    () => () => {
      request.current?.abort()
      checkId.current++
    },
    []
  )

  const load = useCallback(
    (source: string) => {
      if (source.length > MAX_BYTES || new TextEncoder().encode(source).byteLength > MAX_BYTES) {
        setError('Single-file source is limited to 128 KiB.')
        return
      }
      setContractSource(source)
      const validation = validateContract(source)
      if (!validation.valid) {
        setParsedContract(null)
        setError(source.trim() ? validation.errors[0] : null)
        return
      }
      try {
        const outline = parseContract(source)
        setParsedContract(outline)
        setError(null)
      } catch (cause) {
        setParsedContract(null)
        setError(cause instanceof Error ? cause.message : 'The source outline is incomplete.')
      }
    },
    [setContractSource, setParsedContract]
  )

  const readFile = async (file?: File) => {
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.py')) {
      setError('Choose a Python .py file.')
      return
    }
    if (file.size > MAX_BYTES) {
      setError('Single-file source is limited to 128 KiB.')
      return
    }
    try {
      load(await file.text())
      track('contract_loaded', { method: 'file', network: selectedNetwork })
    } catch {
      setError('The file could not be read. Select it again or paste its contents.')
    }
  }
  const check = async () => {
    const id = ++checkId.current,
      source = contractSource,
      network = selectedNetwork
    setChecking(true)
    try {
      const result = await validateRuntimeSource(source, network)
      if (id === checkId.current) {
        setChecked({ source, network, result })
        setRuntimeCheck(
          result.status === 'schema-checked' && result.schema
            ? { source, network, schema: result.schema }
            : null
        )
      }
    } finally {
      if (id === checkId.current) setChecking(false)
    }
  }
  const generate = async () => {
    if (generating || !description.trim() || !authenticated) return
    track('ai_generation_started', { network: selectedNetwork })
    const generationStarted = Date.now()
    setGenerating(true)
    setGenerationError(null)
    const controller = new AbortController()
    request.current = controller
    const timeout = setTimeout(() => controller.abort(), 300_000)
    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description, modelId, network: selectedNetwork }),
        signal: controller.signal
      })
      const data = await response.json()
      if (!response.ok)
        throw new Error(
          typeof data.error === 'string' ? data.error : 'The generation service is unavailable.'
        )
      if (
        typeof data.contract !== 'string' ||
        typeof data.tests !== 'string' ||
        data.contract.length > MAX_BYTES ||
        data.tests.length > MAX_BYTES
      )
        throw new Error('The generation service returned an unsupported artifact.')
      track('ai_generation_succeeded', { network: selectedNetwork, duration_ms: Date.now() - generationStarted })
      setDraft({
        contract: data.contract,
        tests: data.tests,
        model: data.model,
        validation: data.validation,
        remaining: data.remaining
      })
    } catch (cause) {
      track('ai_generation_failed', { network: selectedNetwork, duration_ms: Date.now() - generationStarted })
      setGenerationError(
        controller.signal.aborted
          ? getModel(modelId)?.tier === 'free'
            ? 'Generation was interrupted. The request may still be processing. Check its status before retrying.'
            : 'Generation was interrupted. A provider charge may still apply. Retry only after reviewing the request status.'
          : cause instanceof Error
            ? cause.message
            : 'The draft could not be generated.'
      )
    } finally {
      clearTimeout(timeout)
      request.current = null
      setGenerating(false)
    }
  }
  const result =
    checked?.source === contractSource && checked.network === selectedNetwork
      ? checked.result
      : null

  return (
    <div className="sy-stack">
      <div className="sy-section-heading">
        <div>
          <p className="sy-eyebrow">01 / SOURCE</p>
          <h2>Start with the source.</h2>
        </div>
        {parsedContract?.className && <Badge>{parsedContract.className}</Badge>}
      </div>
      <Tabs
        label="Load contract source"
        items={[
          {
            id: 'upload',
            title: 'Upload',
            content: (
              <div
                className={`sy-source-drop${dragging ? ' is-dragging' : ''}`}
                onDragOver={(event) => {
                  event.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault()
                  setDragging(false)
                  void readFile(event.dataTransfer.files[0])
                }}
              >
                <p>Bring your Python contract.</p>
                <p className="sy-caption">
                  One .py file, up to 128 KiB. Uploading does not deploy it.
                </p>
                <Button variant="secondary" onClick={() => input.current?.click()}>
                  Choose a Python file
                </Button>
                <input
                  ref={input}
                  type="file"
                  accept=".py"
                  hidden
                  aria-label="Python contract file"
                  onChange={(event) => {
                    void readFile(event.target.files?.[0])
                    event.target.value = ''
                  }}
                />
              </div>
            )
          },
          {
            id: 'paste',
            title: 'Paste',
            content: (
              <div className="sy-stack">
                <p className="sy-caption">
                  Paste directly into the source field below, or use your clipboard.
                </p>
                <Button
                  variant="secondary"
                  onClick={async () => {
                    try {
                      load(await navigator.clipboard.readText())
                      track('contract_loaded', { method: 'paste', network: selectedNetwork })
                    } catch {
                      setError(
                        'Clipboard access is unavailable. Paste directly into the source field.'
                      )
                    }
                  }}
                >
                  Read clipboard
                </Button>
              </div>
            )
          },
          {
            id: 'generate',
            title: 'Draft with AI',
            content: (
              <div className="sy-stack">
                <p className="sy-caption">
                  Describe the behavior, permissions, and limits you need. Drafts and generated
                  tests require review. The free preview has availability and request limits. Paid
                  models require a configured service budget.
                </p>
                <SignInButton />
                <div className="sy-field">
                  <label htmlFor="generation-model">Generation model</label>
                  <select
                    id="generation-model"
                    value={modelId}
                    disabled={generating}
                    onChange={(event) => setModelId(event.target.value)}
                  >
                    {!getModel(modelId) && (
                      <option value={modelId}>Configured model unavailable</option>
                    )}
                    {AI_MODELS.map((model) => (
                      <option key={model.id} value={model.id}>
                        {model.label} · {model.tier === 'free' ? 'Free preview' : 'Paid'}
                      </option>
                    ))}
                  </select>
                  <p>{getModel(modelId)?.bestFor}</p>
                </div>
                <div className="sy-field">
                  <label htmlFor="generation-description">What should this contract do?</label>
                  <textarea
                    id="generation-description"
                    rows={5}
                    maxLength={4000}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder="Describe the state, who may change it, and what should happen when a request is rejected."
                  />
                  <p>{description.length} / 4,000 characters</p>
                </div>
                <Button
                  disabled={
                    !authenticated || !description.trim() || generating || !getModel(modelId)
                  }
                  onClick={generate}
                >
                  {generating ? 'Preparing a draft…' : 'Generate a draft'}
                </Button>
                {generating && (
                  <p className="sy-caption" role="status">
                    The provider and runtime checks may take a few minutes. Your current source
                    stays available.
                  </p>
                )}
                {generationError && (
                  <Notice title="Draft unavailable" error>
                    {generationError}
                  </Notice>
                )}
                {draft && (
                  <Notice title="Draft artifacts available">
                    <p>
                      Runtime result on {draft.validation?.network ?? 'an unavailable environment'}:{' '}
                      {draft.validation?.status ?? 'unavailable'}. Generated behavior tests have not
                      run. A schema check is not an execution or security certification.
                    </p>
                    {draft.model && (
                      <p className="sy-caption">
                        Model: {getModel(draft.model)?.label ?? draft.model}.
                      </p>
                    )}
                    <div className="sy-inline-actions">
                      <Button variant="secondary" onClick={() => { load(draft.contract); track('contract_loaded', { method: 'generate', network: selectedNetwork }) }}>
                        Use draft source
                      </Button>
                      <Button
                        variant="quiet"
                        onClick={() => download(draft.contract, 'contract.py')}
                      >
                        Download source
                      </Button>
                      <Button
                        variant="quiet"
                        onClick={() => download(draft.tests, 'test_contract.py')}
                      >
                        Download untrusted tests
                      </Button>
                      <a className="sy-text-link" href="/examples/shipyard_test_host.py" download>
                        Download test host fixture ↗
                      </a>
                    </div>
                    <p className="sy-caption">
                      Keep contract.py, test_contract.py, and shipyard_test_host.py together. Run
                      generated Python only in an isolated sandbox. These mocks do not establish VM
                      execution or consensus.
                    </p>
                    {typeof draft.remaining === 'number' && (
                      <p className="sy-caption">
                        {draft.remaining} requests remain in your current quota window.
                      </p>
                    )}
                  </Notice>
                )}
              </div>
            )
          }
        ]}
      />
      <div className="sy-source-editor">
        <div className="sy-section-heading">
          {advanced ? (
            <span>contract.py</span>
          ) : (
            <label htmlFor="contract-source">contract.py</label>
          )}
          <div className="sy-inline-actions">
            <Link className="sy-text-link" href="/deploy/package">
              Build a multi-file package ↗
            </Link>
            <Button variant="quiet" onClick={() => setAdvanced((value) => !value)}>
              {advanced ? 'Use text editor' : 'Open code editor'}
            </Button>
            <Button
              variant="quiet"
              disabled={!contractSource}
              onClick={() => {
                load('')
                setChecked(null)
                setRuntimeCheck(null)
                resetConstructorArgs()
              }}
            >
              Clear source
            </Button>
          </div>
        </div>
        {advanced ? (
          <Editor
            height="420px"
            language="python"
            theme={theme}
            value={contractSource}
            onChange={(value) => load(value ?? '')}
            options={{
              fontSize: 13,
              fontFamily: 'Commit Mono, monospace',
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              tabSize: 4,
              wordWrap: 'on',
              ariaLabel: 'Contract Python source'
            }}
          />
        ) : (
          <textarea
            id="contract-source"
            className="sy-code-input"
            rows={18}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            value={contractSource}
            onChange={(event) => load(event.target.value)}
            aria-describedby="source-outline-status"
            placeholder="Paste or upload your Python contract."
          />
        )}
      </div>
      <p id="source-outline-status" className="sy-caption">
        {new TextEncoder().encode(contractSource).byteLength.toLocaleString()} / 131,072 bytes. The
        offline outline helps prepare inputs; the selected runtime supplies the authoritative
        schema.
      </p>
      {error && (
        <Notice title="Source needs attention" error>
          {error}
        </Notice>
      )}
      <Button variant="secondary" onClick={check} disabled={!contractSource.trim() || checking}>
        {checking ? 'Checking the runtime…' : 'Check runtime schema'}
      </Button>
      {result && (
        <Notice
          title={
            result.status === 'schema-checked'
              ? 'Schema accepted'
              : result.status === 'unavailable'
                ? 'Runtime check unavailable'
                : 'Runtime rejected the source'
          }
          error={result.status === 'rejected'}
        >
          <p>
            {result.status === 'schema-checked'
              ? 'The selected runtime accepted this source schema. Execution behavior, security, and fee coverage still require testing.'
              : result.errors.join('\n')}
          </p>
          <p className="sy-caption">
            {result.network} · {new Date(result.checkedAt).toLocaleString()}
          </p>
        </Notice>
      )}
    </div>
  )
}
