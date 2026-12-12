'use client'

import { useState } from 'react'
import { useConnection } from 'wagmi'
import { useDeployStore } from './useDeployStore'
import { useTransactionReview } from './useTransactionReview'
import { deployContract } from '@/lib/genlayer/deploy'
import { asWalletProvider } from '@/lib/genlayer/provider'
import type { DeployLog, DeployResult } from '@/types'

export function useStudionetTest() {
  const { address, isConnected, connector } = useConnection()
  const { contractSource, parsedContract, constructorArgs } = useDeployStore()
  const review = useTransactionReview()
  const [status, setStatus] = useState<'idle' | 'deploying' | 'pending' | 'success' | 'error'>('idle')
  const [result, setResult] = useState<DeployResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [logs, setLogs] = useState<DeployLog[]>([])
  const canTest = Boolean(contractSource.trim() && parsedContract?.className && isConnected && address && status !== 'deploying')
  async function runTest() {
    if (!canTest || !address || !connector) return
    setStatus('deploying'); setError(null); setResult(null); setLogs([])
    try {
      const response = await deployContract({ contractSource, constructorArgs, networkId: 'studionet', address,
        provider: asWalletProvider(await connector.getProvider()), reviewQuote: review.reviewQuote, signal: review.getSignal(),
        onLog: log => setLogs(previous => [...previous, { ...log, id: crypto.randomUUID(), timestamp: Date.now() }]),
      })
      setResult(response); setStatus(response.outcome === 'finalized' ? 'success' : 'pending')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Test deployment failed.'); setStatus('error') }
  }
  function reset() { setStatus('idle'); setResult(null); setError(null); setLogs([]) }
  return { status, result, error, logs, canTest, runTest, reset, reviewPanel: review.reviewPanel }
}
