'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { keccak256, toHex } from 'viem'
import { useConnection } from 'wagmi'
import AppPage from '@/components/layout/AppPage'
import { Badge, Button, Notice } from '@/components/ui/Foundation'
import { ConnectButton } from '@/components/wallet/ConnectButton'
import RuntimeArguments from '@/components/contracts/RuntimeArguments'
import { useDeployStore } from '@/hooks/useDeployStore'
import { useTransactionReview } from '@/hooks/useTransactionReview'
import { checkComparisonSource, comparisonCanPrepare, assertComparisonCurrent, type ComparisonEvidence } from '@/lib/genlayer/comparison'
import { getAllNetworks, NETWORKS } from '@/lib/genlayer/networks'
import { deployContract } from '@/lib/genlayer/deploy'
import { asWalletProvider } from '@/lib/genlayer/provider'
import { encodeFormInvocation } from '@/lib/genlayer/form-values'
import type { DeployResult, NetworkId } from '@/types'

function ComparisonColumn({ source, network }: { source: string; network: NetworkId }) {
  const environment = NETWORKS[network]
  const { address, isConnected, connector } = useConnection()
  const review = useTransactionReview()
  const initial = useDeployStore.getState().constructorArgs
  const [values, setValues] = useState<Record<string, string>>({ ...initial })
  const [check, setCheck] = useState<ComparisonEvidence | null>(null)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const [busy, setBusy] = useState<'schema' | 'deploy' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ source: string; deployment: DeployResult } | null>(null)
  const eligible = comparisonCanPrepare(check, source, network, now)
  const current = check?.sourceHash === keccak256(toHex(source)) ? check.result : null
  const schema = current?.status === 'schema-checked' ? current.schema : null
  async function validate() {
    const snapshot = source
    setBusy('schema')
    setError(null)
    try {
      setCheck(null)
      setCheck(await checkComparisonSource(snapshot, network))
      setNow(Date.now())
    } catch {
      setError('The runtime schema check could not complete.')
    } finally {
      setBusy(null)
    }
  }
  async function deploy() {
    if (!environment.writeEnabled || !schema || !check || !eligible || !address || !connector) return
    setBusy('deploy')
    setError(null)
    try {
      await assertComparisonCurrent(check, source, network)
      encodeFormInvocation(values, schema.ctor)
      const snapshot = source
      const deployment = await deployContract({
        contractSource: snapshot,
        constructorArgs: values,
        networkId: network,
        expectedEnvironmentId: check.environmentAfter!,
        address,
        provider: asWalletProvider(await connector.getProvider()),
        reviewQuote: review.reviewQuote,
        signal: review.getSignal(),
        onLog: () => {},
      })
      setResult({ source: snapshot, deployment })
    } catch (cause) {
      setCheck(null)
      setError(
        cause instanceof Error
          ? cause.message
          : 'The deployment could not complete. Check Transactions before retrying.'
      )
    } finally {
      setBusy(null)
    }
  }
  return (
    <section className="sy-panel sy-stack">
      {review.reviewPanel}
      <div className="sy-section-heading">
        <h2>{NETWORKS[network].name}</h2>
        <Badge>{NETWORKS[network].status}</Badge>
      </div>
      <p className="sy-caption">{NETWORKS[network].description}</p>
      <Button variant="secondary" onClick={validate} disabled={!environment.rpcUrl || !source.trim() || busy !== null}>
        {busy === 'schema' ? 'Checking runtime…' : 'Check this runtime'}
      </Button>
      {current && (
        <Notice
          title={
            current.status === 'schema-checked'
              ? 'Schema accepted'
              : current.status === 'rejected'
                ? 'Source rejected'
                : 'Runtime unavailable'
          }
          error={current.status === 'rejected'}
        >
          {current.status === 'schema-checked'
            ? 'This source passed schema generation. Behavior, security, and fee allocations still require testing.'
            : current.errors.join('\n')}
        </Notice>
      )}
      {current && <p className="sy-caption sy-break">Source digest {current.sourceHash}. Checked <time dateTime={current.checkedAt}>{current.checkedAt}</time>.</p>}
      {check && <p className="sy-caption sy-break">Environment before: {check.environmentBefore ?? 'Unavailable'}. Environment after: {check.environmentAfter ?? 'Unavailable'}. {eligible ? 'Recent matching snapshot; signing checks it again.' : 'Historical or unbound snapshot. Check this runtime again before preparing a deployment.'}</p>}
      {schema && environment.writeEnabled && (
        <RuntimeArguments
          method={schema.ctor}
          values={values}
          onChange={(name, value) => setValues((previous) => ({ ...previous, [name]: value }))}
          disabled={busy !== null}
        />
      )}{' '}
      {!environment.writeEnabled ? (
        <p className="sy-caption">Execution is unavailable on this deployment. {environment.rpcUrl ? 'A configured endpoint supports schema checks.' : 'Configure an approved read endpoint to check the schema.'}</p>
      ) : !isConnected ? (
        <ConnectButton chainStatus="none" />
      ) : (
        <Button onClick={deploy} disabled={!eligible || !schema || busy !== null}>
          {busy === 'deploy' ? 'Preparing or tracking…' : 'Review a separate deployment'}
        </Button>
      )}
      {error && (
        <Notice title="Comparison action unavailable" error>
          {error}
        </Notice>
      )}
      {result && (
        <Notice
          title={
            result.deployment.outcome === 'finalized'
              ? 'Deployment finalized'
              : 'Submission retained'
          }
        >
          <p className="sy-break">Transaction: {result.deployment.transactionHash}</p>
          {result.source !== source && (
            <p>This result belongs to the previous source, before your latest edit.</p>
          )}
          {result.deployment.contractAddress && (
            <Link
              className="sy-text-link"
              href={`/interact/${result.deployment.contractAddress}?network=${network}`}
            >
              Inspect current contract ↗
            </Link>
          )}
          <p>
            <Link className="sy-text-link" href="/history">
              Follow in Transactions
            </Link>
          </p>
        </Notice>
      )}
    </section>
  )
}

export default function EnvironmentComparison() {
  const store = useDeployStore()
  const [source, setSource] = useState(store.contractSource)
  const options = getAllNetworks().filter(network => network.status !== 'retired')
  const [first, setFirst] = useState<NetworkId>('studionet')
  const [second, setSecond] = useState<NetworkId>('studio-dev')
  return (
    <AppPage
      eyebrow="ADVANCED / ENVIRONMENTS"
      title={
        <>
          Compare the <em>runtimes.</em>
        </>
      }
      description="Check one source against two environments and, when needed, review a separate deployment in each. These checks do not benchmark network performance."
    >
      <div className="sy-panel sy-stack">
        <div className="sy-field">
          <label htmlFor="comparison-source">Python source</label>
          <textarea
            id="comparison-source"
            className="sy-code-input"
            rows={10}
            maxLength={131072}
            value={source}
            onChange={(event) => setSource(event.target.value)}
            spellCheck={false}
          />
          <p>
            Source is initialized from Build and stays editable here. Each environment supplies its
            own schema and fee review.
          </p>
        </div>
        <div className="sy-dashboard-grid">
          {[
            { label: 'First environment', value: first, set: setFirst },
            { label: 'Second environment', value: second, set: setSecond },
          ].map((choice, index) => (
            <div className="sy-field" key={index}>
              <label htmlFor={`comparison-network-${index}`}>{choice.label}</label>
              <select
                id={`comparison-network-${index}`}
                value={choice.value}
                onChange={(event) => choice.set(event.target.value as NetworkId)}
              >
                {options.map((network) => (
                  <option key={network.id} value={network.id}>
                    {network.name}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </div>
      {first === second && (
        <Notice title="The same environment is selected twice">
          Choose distinct environments for a useful comparison. Each deployment is an independent
          transaction.
        </Notice>
      )}
      <div className="sy-dashboard-grid" style={{ marginTop: 28 }}>
        <ComparisonColumn key={`first:${first}`} network={first} source={source} />
        <ComparisonColumn key={`second:${second}`} network={second} source={source} />
      </div>
    </AppPage>
  )
}
