'use client'

import { readCachedSource } from '@/lib/genlayer/source-cache'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { decodeSharedSource } from '@/lib/genlayer/shared-source'
import { useDeployStore } from '@/hooks/useDeployStore'
import { parseContract, validateContract } from '@/lib/genlayer/parser'
import { hasDiff } from '@/lib/diff'
import ContractUploader from '@/components/deploy/ContractUploader'
import NetworkSelector from '@/components/deploy/NetworkSelector'
import DeployForm from '@/components/deploy/DeployForm'
import DeployLogs from '@/components/deploy/DeployLogs'
import FaucetWidget from '@/components/deploy/FaucetWidget'
import ContractDiff from '@/components/deploy/ContractDiff'
import { getNetwork } from '@/lib/genlayer/networks'
import AppPage from '@/components/layout/AppPage'
import { Badge, Notice } from '@/components/ui/Foundation'

// Isolated so useSearchParams is inside a Suspense boundary (Next.js 14 requirement)
function SourceLoader() {
  const searchParams = useSearchParams()
  const { setContractSource, setParsedContract } = useDeployStore()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const encoded = searchParams.get('source')
    if (!encoded) return
    setError(null)
    const decoded = decodeSharedSource(encoded)
    if (!decoded) { setError('This shared source is incomplete or exceeds the supported size. Upload the original Python file.'); return }
    const validation = validateContract(decoded)
    if (validation.valid) {
      try {
        const parsed = parseContract(decoded)
        setContractSource(decoded)
        setParsedContract(parsed)
      } catch { setError('The shared source has an incomplete Python signature. Upload or paste the original source to edit it.') }
    } else setError(validation.errors[0] ?? 'The shared source could not be loaded.')
  }, [searchParams, setContractSource, setParsedContract])

  return error ? <Notice title="Shared source could not be loaded" error>{error}</Notice> : null
}

export default function DeployPage() {
  const { contractSource, parsedContract, selectedNetwork } = useDeployStore()
  const [prevSource, setPrevSource] = useState<string | null>(null)
  const network = getNetwork(selectedNetwork)

  // Check if this contract was previously deployed and source differs
  useEffect(() => {
    if (!parsedContract?.className || !contractSource) {
      setPrevSource(null)
      return
    }
    try {
      const history = JSON.parse(localStorage.getItem('gendeploy:deployments') ?? '[]')
      const match = history.find(
        (d: { contractName: string; address: string; network?: string }) =>
          d.contractName === parsedContract.className && d.network === selectedNetwork
      )
      if (match) {
        const stored = readCachedSource(selectedNetwork, match.address)
        if (stored && hasDiff(stored, contractSource)) {
          setPrevSource(stored)
        } else {
          setPrevSource(null)
        }
      } else {
        setPrevSource(null)
      }
    } catch {
      setPrevSource(null)
    }
  }, [contractSource, parsedContract?.className, selectedNetwork])

  return (
    <AppPage eyebrow="BUILD / NEW DEPLOYMENT" title="Put your contract to work." description="Prepare your source, check the selected runtime, and review the transaction before signing." actions={<Badge>{network.name}</Badge>}>
      <Suspense fallback={null}>
        <SourceLoader />
      </Suspense>

        {/* Faucet widget: shows when wallet is connected with 0 balance on testnet */}
        <div className="mb-5">
          <FaucetWidget />
        </div>

        {/* Diff view: shows when re-deploying a changed contract */}
        {prevSource && parsedContract && (
          <div className="mb-5">
            <ContractDiff
              oldSource={prevSource}
              newSource={contractSource}
              contractName={parsedContract.className}
            />
          </div>
        )}

        <div className="sy-build-grid">
          <section className="sy-panel sy-build-source" aria-label="Contract source">
            <ContractUploader />
          </section>
          <section className="sy-panel sy-stack" aria-label="Deployment configuration">
            <NetworkSelector />
            <div className="sy-divider">
              <DeployForm />
            </div>
          </section>
          <section className="sy-panel sy-build-outcome" aria-label="Deployment outcome">
            <DeployLogs />
          </section>
        </div>
    </AppPage>
  )
}
