'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { keccak256, toHex } from 'viem'
import { useConnection } from 'wagmi'
import AppPage from '@/components/layout/AppPage'
import { Badge, Button, EmptyState, Notice, Table } from '@/components/ui/Foundation'
import RuntimeArguments from '@/components/contracts/RuntimeArguments'
import TransactionStatus from '@/components/transactions/TransactionStatus'
import NetworkSelector from './NetworkSelector'
import { ConnectButton } from '@/components/wallet/ConnectButton'
import { useDeployStore } from '@/hooks/useDeployStore'
import { useTransactionReview } from '@/hooks/useTransactionReview'
import {
  inspectContractPackage,
  MAX_PACKAGE_BYTES,
  type ContractPackage
} from '@/lib/genlayer/contract-package'
import { validateRuntimePackage, type RuntimeValidation } from '@/lib/genlayer/validation'
import { parseContract } from '@/lib/genlayer/parser'
import { defaultArgument } from '@/lib/genlayer/arguments'
import { deployContractPackage } from '@/lib/genlayer/deploy-package'
import { asWalletProvider } from '@/lib/genlayer/provider'
import { NETWORKS } from '@/lib/genlayer/networks'
import type { TransactionRecord } from '@/lib/genlayer/transaction-store'

export default function PackageDeployment() {
  const network = useDeployStore((state) => state.selectedNetwork)
  const { address, isConnected, connector } = useConnection()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const review = useTransactionReview()
  const [pkg, setPackage] = useState<ContractPackage | null>(null)
  const [filename, setFilename] = useState('')
  const [validation, setValidation] = useState<RuntimeValidation | null>(null)
  const [values, setValues] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [transaction, setTransaction] = useState<TransactionRecord | null>(null)
  const request = useRef(0)
  useEffect(() => {
    request.current++
    setValidation(null)
    setChecking(false)
  }, [network])
  const hash = pkg ? keccak256(toHex(pkg.bytes)) : null
  const current =
    validation?.status === 'schema-checked' &&
    validation.network === network &&
    validation.sourceHash === hash
      ? validation
      : null
  async function load(file: File | undefined) {
    const id = ++request.current
    setValidation(null)
    setPackage(null)
    setValues({})
    setError(null)
    setChecking(false)
    setFilename('')
    if (!file) return
    try {
      if (file.size > MAX_PACKAGE_BYTES) throw new Error('The complete package exceeds 512 KiB.')
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (id !== request.current) return
      setPackage(inspectContractPackage(bytes))
      setFilename(file.name)
    } catch (cause) {
      if (id === request.current)
        setError(cause instanceof Error ? cause.message : 'The package could not be inspected.')
    }
  }
  async function check() {
    if (!pkg) return
    const id = ++request.current
    setChecking(true)
    setError(null)
    const result = await validateRuntimePackage(pkg.bytes, network)
    if (id !== request.current) return
    setValidation(result)
    setChecking(false)
    if (result.status === 'schema-checked' && result.schema) {
      const outline = parseContract(pkg.entrySource)
      const parameters = [
        ...result.schema.ctor.params.map(([name]) => name),
        ...Object.keys(result.schema.ctor.kwparams)
      ]
      setValues(
        Object.fromEntries(
          parameters.map((name) => {
            const parameter = outline.constructorParams.find((item) => item.name === name)
            return [name, parameter ? defaultArgument(parameter) : '']
          })
        )
      )
    }
  }
  async function deploy() {
    if (!pkg || !current || !address || !connector) return
    setBusy(true)
    setError(null)
    try {
      const provider = asWalletProvider(await connector.getProvider())
      const result = await deployContractPackage(pkg.bytes, values, network, address, {
        provider,
        reviewQuote: review.reviewQuote,
        signal: review.getSignal(),
        onUpdate: setTransaction
      })
      setTransaction(result)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Package deployment did not complete. Keep any submitted transaction identity and resume it from Transactions.'
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <AppPage
      eyebrow="BUILD / MULTI-FILE PACKAGE"
      title={
        <>
          More than <em>one file.</em>
        </>
      }
      description="Inspect a bounded Python package, check its exact bytes on the selected runtime, and review deployment before signing."
      actions={
        <Link className="sy-button sy-button-secondary" href="/deploy">
          Single-file Build ↗
        </Link>
      }
    >
      {review.reviewPanel}
      <Notice title="Advanced package workflow">
        Packages use the pinned executor 0.4 multi-file runner and an uncompressed ZIP. Each file is
        at most 256 KiB; the complete archive is at most 512 KiB and 64 files. Inspection does not
        run source in your browser or on the Shipyard server. The selected GenVM performs the schema
        check.
      </Notice>
      <div className="sy-dashboard-grid" style={{ marginTop: 28 }}>
        <section className="sy-panel sy-stack">
          <h2>Inspect your package</h2>
          <div className="sy-field">
            <label htmlFor="contract-package">Contract ZIP package</label>
            <input
              id="contract-package"
              type="file"
              accept=".zip,application/zip"
              disabled={busy || checking}
              onChange={(event) => void load(event.target.files?.[0])}
            />
          </div>
          <p className="sy-caption">
            The archive must contain runner.json and contract/__init__.py. Python modules and UTF-8
            data belong under contract/. Comments, compression, links, duplicate names, and
            traversal paths are rejected.
          </p>
          <div className="sy-inline-actions">
            <a className="sy-text-link" href="/examples/multi-file.zip" download>
              Download a working example ↗
            </a>
            <Link className="sy-text-link" href="/blog/package-contracts">
              Packaging guide ↗
            </Link>
          </div>
          {pkg ? (
            <>
              <p>
                <strong>{filename}</strong>{' '}
                <Badge>
                  {pkg.files.length} files · {pkg.bytes.length.toLocaleString()} bytes
                </Badge>
              </p>
              <p className="sy-caption sy-full-address">Package identity: {hash}</p>
              <p className="sy-caption sy-full-address">Runner: {pkg.runner}</p>
              <Table
                caption="Exact package contents"
                headings={['Path', 'Bytes']}
                rows={pkg.files.map((file) => [file.path, file.bytes.length.toLocaleString()])}
              />
              <details className="sy-details">
                <summary>Inspect contract/__init__.py</summary>
                <pre className="sy-source-preview">
                  <code>{pkg.entrySource}</code>
                </pre>
              </details>
              <Button variant="secondary" onClick={() => void check()} disabled={checking || busy}>
                {checking ? 'Checking package schema…' : 'Check package runtime schema'}
              </Button>
            </>
          ) : (
            <EmptyState title="Choose a package to begin">
              A package supports local Python modules and larger source files. Uploaded bytes are
              retained unchanged.
            </EmptyState>
          )}
          {validation && (
            <Notice
              title={
                current
                  ? 'Package schema accepted'
                  : validation.status === 'unavailable'
                    ? 'Package runtime unavailable'
                    : 'Package schema rejected'
              }
              error={validation.status === 'rejected'}
            >
              {current
                ? 'This runtime accepted the exact package schema. Behavior, security, evidence quality, and fee coverage still require testing.'
                : validation.errors.join('\n')}
            </Notice>
          )}
        </section>
        <section className="sy-panel sy-stack">
          <h2>Environment and constructor</h2>
          <NetworkSelector />
          {current?.schema ? (
            <RuntimeArguments
              method={current.schema.ctor}
              values={values}
              onChange={(name, value) => setValues((previous) => ({ ...previous, [name]: value }))}
              disabled={busy}
            />
          ) : (
            <p className="sy-caption">
              Check the package runtime schema to load authoritative constructor fields.
            </p>
          )}
          {!mounted || !isConnected ? (
            <ConnectButton />
          ) : (
            <Button
              onClick={() => void deploy()}
              disabled={!current || busy || !NETWORKS[network].writeEnabled}
            >
              {busy ? 'Preparing or tracking deployment…' : 'Review package deployment'}
            </Button>
          )}
          <p className="sy-caption">
            Fees are reviewed separately. The package schema is checked again before signing.
            Package bytes are not stored as editable Python in browser history; keep the original
            ZIP. Submitted transaction identities remain in Transactions.
          </p>
        </section>
      </div>
      {error && (
        <Notice title="Package needs attention" error>
          {error}
        </Notice>
      )}
      {transaction && <TransactionStatus transaction={transaction} />}
    </AppPage>
  )
}
