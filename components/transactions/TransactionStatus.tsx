'use client'

import { useState } from 'react'
import { useConnection } from 'wagmi'
import { formatEther } from 'viem'
import { NETWORKS } from '@/lib/genlayer/networks'
import { trackTransaction } from '@/lib/genlayer/transactions'
import {
  recoveryCapabilities,
  recoverTransaction,
  refreshRecoveryReceipts,
  type RecoveryCapabilities
} from '@/lib/genlayer/recovery'
import { asWalletProvider } from '@/lib/genlayer/provider'
import { isTerminalTransaction, type TransactionRecord } from '@/lib/genlayer/transaction-store'
import { useTransactionReview } from '@/hooks/useTransactionReview'
import { Badge, Button, Notice } from '@/components/ui/Foundation'
import { useAuth } from '@/components/providers/SiweAuthProvider'

export default function TransactionStatus({ transaction }: { transaction: TransactionRecord }) {
  const { address, connector } = useConnection()
  const [current, setCurrent] = useState(transaction)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [capabilities, setCapabilities] = useState<RecoveryCapabilities | null>(null)
  const review = useTransactionReview()
  const auth = useAuth()
  const [syncMessage, setSyncMessage] = useState<string | null>(null)
  const item = current.updatedAt > transaction.updatedAt ? current : transaction
  const isOwner = address?.toLowerCase() === item.account.toLowerCase()
  async function resume() {
    setBusy(true)
    setError(null)
    try {
      setCurrent(
        await refreshRecoveryReceipts(
          await trackTransaction(item, { onUpdate: setCurrent, signal: review.getSignal() })
        )
      )
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Tracking is unavailable. Keep the recorded identity before retrying.'
      )
    } finally {
      setBusy(false)
    }
  }
  async function checkRecovery() {
    setBusy(true)
    setError(null)
    try {
      setCapabilities(await recoveryCapabilities(item))
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Recovery availability could not be checked.'
      )
    } finally {
      setBusy(false)
    }
  }
  async function checkRecoverySettlements() {
    setBusy(true)
    setError(null)
    try {
      setCurrent(await refreshRecoveryReceipts(item))
    } catch {
      setError(
        'Recovery settlement receipts could not be checked. Keep the recorded hashes before retrying.'
      )
    } finally {
      setBusy(false)
    }
  }
  async function recover(action: 'cancel' | 'appeal' | 'top-up') {
    if (!connector || !isOwner) return
    setBusy(true)
    setError(null)
    try {
      setCurrent(
        await recoverTransaction(
          item,
          action,
          asWalletProvider(await connector.getProvider()),
          review.reviewQuote,
          review.getSignal()
        )
      )
      setCapabilities(null)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Recovery did not complete. Check the recorded hashes before retrying.'
      )
    } finally {
      setBusy(false)
    }
  }
  async function sync() {
    setBusy(true)
    setError(null)
    setSyncMessage(null)
    try {
      const response = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ network: item.networkId, hash: item.hash })
      })
      const result = await response.json()
      if (!response.ok)
        throw new Error(result.error ?? 'The server observation could not be synchronized.')
      setSyncMessage(
        `Server observation refreshed: ${result.phase}. Local recovery still uses fresh RPC checks.`
      )
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Transaction synchronization is unavailable.'
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="sy-panel sy-stack" aria-label="Transaction status">
      {review.reviewPanel}
      <div className="sy-section-heading">
        <h3>
          {item.kind === 'deploy'
            ? (item.contractName ?? 'Contract deployment')
            : (item.method ?? 'Contract write')}
        </h3>
        <Badge state={item.successful ? 'success' : item.phase === 'failed' ? 'error' : 'pending'}>
          {item.phase}
        </Badge>
      </div>
      {item.provenance === 'imported-archive' && (
        <p className="sy-caption">
          Imported reference. The archive itself does not prove execution, ownership, or fees.
        </p>
      )}
      <p role="status">
        {NETWORKS[item.networkId].name}: {item.phase}.{' '}
        {item.successful
          ? 'Execution succeeded and finalized.'
          : item.phase === 'decided'
            ? 'A decision exists. Final settlement is pending.'
            : ''}
      </p>
      <p className="break-all">
        {item.hashKind === 'settlement' ? 'Settlement hash' : 'GenLayer transaction ID'}:{' '}
        {item.hash}
      </p>
      {item.settlementHash && item.settlementHash !== item.hash && (
        <p className="break-all">Settlement hash: {item.settlementHash}</p>
      )}
      {item.executionResultName && <p>Execution result: {item.executionResultName}</p>}
      {item.consensusOutcome && <p>Consensus outcome: {item.consensusOutcome}</p>}
      {item.queuePosition && <p>Queue position: {item.queuePosition}</p>}
      <dl className="sy-facts">
        <div>
          <dt>Original protocol deposit</dt>
          <dd>{formatEther(BigInt(item.fees.deposit))} GEN</dd>
        </div>
        <div>
          <dt>Transferred value</dt>
          <dd>{formatEther(BigInt(item.fees.value))} GEN</dd>
        </div>
        <div>
          <dt>Consumed fees</dt>
          <dd>
            {item.consumedFees !== undefined
              ? `${formatEther(BigInt(item.consumedFees))} GEN`
              : 'Not exposed by the current receipt adapter'}
          </dd>
        </div>
        <div>
          <dt>Refund</dt>
          <dd>
            {item.refundedFees !== undefined
              ? `${formatEther(BigInt(item.refundedFees))} GEN`
              : isTerminalTransaction(item)
                ? 'Check settlement details in the explorer'
                : 'Pending final settlement'}
          </dd>
        </div>
      </dl>
      {(item.consumedFees !== undefined || item.refundedFees !== undefined) && (
        <p className="sy-caption">
          Consumption and refunds are totals for this transaction, including settled top-ups. They
          exclude wallet gas and transferred GEN. A total refund does not identify each contributing
          wallet’s share.
        </p>
      )}
      {item.error && <p>{item.error}</p>}
      {error && (
        <Notice title="Transaction action unavailable" error>
          {error}
        </Notice>
      )}
      {syncMessage && <Notice title="Server observation updated">{syncMessage}</Notice>}
      {item.recoveryHashes?.map((recovery) => (
        <p key={recovery.hash} className="break-all">
          {recovery.action} settlement hash: {recovery.hash}
          <br />
          Recovery settlement: {recovery.status ?? 'submitted, confirmation unavailable'}
          {recovery.error && <> · {recovery.error}</>}
        </p>
      ))}
      <div className="sy-inline-actions">
        {item.recoveryHashes?.some(
          (recovery) => !recovery.status || recovery.status === 'submitted'
        ) && (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void checkRecoverySettlements()}
          >
            Check recovery settlements
          </Button>
        )}
        {!isTerminalTransaction(item) && (
          <Button variant="secondary" disabled={busy} onClick={() => void resume()}>
            {busy ? 'Checking transaction' : 'Resume tracking'}
          </Button>
        )}
        {!isTerminalTransaction(item) && isOwner && (
          <Button variant="quiet" disabled={busy} onClick={() => void checkRecovery()}>
            Check recovery actions
          </Button>
        )}
        {capabilities?.cancel && (
          <Button variant="secondary" disabled={busy} onClick={() => void recover('cancel')}>
            Request cancellation
          </Button>
        )}
        {capabilities?.topUp && (
          <Button variant="secondary" disabled={busy} onClick={() => void recover('top-up')}>
            Review fee top-up
          </Button>
        )}
        {capabilities?.appealCharge !== undefined && (
          <Button variant="secondary" disabled={busy} onClick={() => void recover('appeal')}>
            Review appeal
          </Button>
        )}
        {item.kind === 'write' &&
          item.networkId !== 'localnet' &&
          auth.authenticated &&
          auth.sessionAddress?.toLowerCase() === item.account.toLowerCase() && (
            <Button variant="quiet" disabled={busy} onClick={sync}>
              Sync server observation
            </Button>
          )}
      </div>
      {capabilities &&
        !capabilities.cancel &&
        !capabilities.topUp &&
        capabilities.appealCharge === undefined && (
          <p>No recovery action could be verified for the current state.</p>
        )}
      {item.successful && item.contractAddress && (
        <p>
          <a href={`/interact/${item.contractAddress}?network=${item.networkId}`}>Open contract</a>
        </p>
      )}
      {NETWORKS[item.networkId].explorerUrl && (
        <p>
          <a
            href={`${NETWORKS[item.networkId].explorerUrl}/tx/${item.settlementHash ?? item.hash}`}
            target="_blank"
            rel="noreferrer"
          >
            Open transaction explorer
          </a>
        </p>
      )}
    </section>
  )
}
