'use client'

import { useState, useCallback } from 'react'
import { useConnection } from 'wagmi'
import type { CalldataEncodable } from 'genlayer-js/types'
import { readContractMethod } from '@/lib/genlayer/client'
import { executeTransaction } from '@/lib/genlayer/transactions'
import { asWalletProvider } from '@/lib/genlayer/provider'
import { stringifyResult } from '@/lib/genlayer/serialization'
import type { TransactionRecord } from '@/lib/genlayer/transaction-store'
import { useTransactionReview } from './useTransactionReview'
import { useDeployStore } from './useDeployStore'
import { track } from '@/lib/analytics'
import type { NetworkId } from '@/types'
import { assertEnvironmentIdentity } from '@/lib/genlayer/environment'

export function useReadMethod(contractAddress: string, methodName: string) {
  const { selectedNetwork } = useDeployStore()
  const { address } = useConnection()
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const call = useCallback(
    async (
      args: CalldataEncodable[] = [],
      networkOverride?: NetworkId,
      kwargs: Record<string, CalldataEncodable> = {},
      expectedEnvironment?: string
    ) => {
      setLoading(true)
      setResult(null)
      setError(null)
      const network = networkOverride ?? selectedNetwork
      try {
        await assertEnvironmentIdentity(network, expectedEnvironment)
        track('read_method_called', { method_name: methodName, network })
        const value = await readContractMethod(
          network,
          contractAddress,
          methodName,
          args,
          address,
          kwargs
        )
        track('read_method_succeeded', { network })
        setResult(typeof value === 'string' ? value : stringifyResult(value, 2))
      } catch (cause) {
        track('read_method_failed', { network })
        setError(cause instanceof Error ? cause.message : 'Read failed.')
      } finally {
        setLoading(false)
      }
    },
    [selectedNetwork, contractAddress, methodName, address]
  )
  return {
    call,
    loading,
    result,
    error,
    reset: () => {
      setResult(null)
      setError(null)
    }
  }
}
export function useWriteMethod(contractAddress: string, methodName: string) {
  const { selectedNetwork } = useDeployStore()
  const { address, isConnected, connector } = useConnection()
  const review = useTransactionReview()
  const [loading, setLoading] = useState(false)
  const [transaction, setTransaction] = useState<TransactionRecord | null>(null)
  const [error, setError] = useState<string | null>(null)
  async function execute(
    args: CalldataEncodable[] = [],
    networkOverride?: NetworkId,
    value = 0n,
    kwargs: Record<string, CalldataEncodable> = {},
    expectedEnvironment?: string
  ) {
    if (!isConnected || !address || !connector) {
      setError('Connect your wallet before writing.')
      return
    }
    setLoading(true)
    setTransaction(null)
    setError(null)
    const network = networkOverride ?? selectedNetwork
    try {
      await assertEnvironmentIdentity(network, expectedEnvironment)
      const result = await executeTransaction(
        {
          kind: 'write',
          networkId: network,
          account: address,
          address: contractAddress,
          method: methodName,
          args,
          kwargs,
          value,
          expectedEnvironmentId: expectedEnvironment
        },
        {
          provider: asWalletProvider(await connector.getProvider()),
          reviewQuote: review.reviewQuote,
          signal: review.getSignal(),
          onUpdate: setTransaction
        }
      )
      if (result.successful)
        track('write_method_succeeded', {
          network,
          method_name: methodName,
          transaction_hash: result.hash
        })
      else if (result.phase === 'failed' || result.phase === 'cancelled')
        setError(result.error ?? `Transaction ${result.phase}.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Write could not be submitted.')
    } finally {
      setLoading(false)
    }
  }
  return {
    execute,
    loading,
    transaction,
    txHash: transaction?.hash ?? null,
    error,
    reviewPanel: review.reviewPanel,
    reset: () => {
      setTransaction(null)
      setError(null)
    }
  }
}
