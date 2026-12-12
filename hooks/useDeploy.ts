'use client'

import { useConnection } from 'wagmi'
import { useDeployStore } from './useDeployStore'
import { useTransactionReview } from './useTransactionReview'
import { deployContract } from '@/lib/genlayer/deploy'
import { asWalletProvider } from '@/lib/genlayer/provider'
import { track } from '@/lib/analytics'
import { NETWORKS } from '@/lib/genlayer/networks'
export { coerceArgs } from '@/lib/genlayer/arguments'

export function useDeploy() {
  const { address, isConnected, connector } = useConnection()
  const review = useTransactionReview()
  const store = useDeployStore()
  const { contractSource, parsedContract, constructorArgs, selectedNetwork, deploy, runtimeCheck } = store
  const canDeploy = Boolean(contractSource.trim() && parsedContract?.className && runtimeCheck?.source === contractSource && runtimeCheck.network === selectedNetwork && isConnected && address && NETWORKS[selectedNetwork].writeEnabled && !['deploying', 'validating'].includes(deploy.status))
  async function run() {
    if (!canDeploy || !address || !connector) return
    store.resetDeploy()
    store.setDeployStatus('validating')
    const started = Date.now()
    track('deployment_started', { network: selectedNetwork, contract_name: parsedContract?.className })
    try {
      const provider = asWalletProvider(await connector.getProvider())
      store.setDeployStatus('deploying')
      const result = await deployContract({ contractSource, constructorArgs, networkId: selectedNetwork, address, provider, onLog: store.addLog, reviewQuote: review.reviewQuote, signal: review.getSignal() })
      store.setDeployResult(result)
      if (result.outcome === 'finalized') {
        track('deployment_succeeded', { network: selectedNetwork, contract_name: result.contractName, contract_address: result.contractAddress, transaction_hash: result.transactionHash, duration_ms: Date.now() - started })
      } else track('deployment_pending', { network: selectedNetwork, transaction_hash: result.transactionHash })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Deployment could not be completed.'
      store.setDeployError(message)
      track('deployment_failed', { network: selectedNetwork, error: message })
    }
  }
  return { deploy, canDeploy, run, reset: store.resetDeploy, reviewPanel: review.reviewPanel }
}
