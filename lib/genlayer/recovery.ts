import { createTopUpFeesDistribution } from 'genlayer-js'
import {
  concat,
  encodeFunctionData,
  decodeFunctionData,
  keccak256,
  stringToBytes,
  toBytes
} from 'viem'
import type { TransactionFeeEstimate } from 'genlayer-js/types'
import { getSdkChain } from './chains'
import {
  createReadClient,
  createSignerClientWithProvider,
  checkedHash,
  checkedAddress
} from './client'
import { verifyNetwork } from './capabilities'
import {
  createFeeQuote,
  assertWallet,
  prepareWallet,
  trackTransaction,
  type ReviewQuote
} from './transactions'
import { withWalletLock, type WalletProvider } from './provider'
import { feeEstimateOptions } from './fees'
import { saveTransaction, type TransactionRecord } from './transaction-store'
import { rpcRequest, record } from './rpc'
import { readWithDeadline } from './deadline'
import { assertExecutionNetwork, isNetworkId, NETWORKS } from './networks'
import { transactionsStatusNumberToName } from 'genlayer-js/types'

export interface RecoveryCapabilities {
  cancel: boolean
  appealCharge?: bigint
  decisionId?: string
  topUp?: TransactionFeeEstimate
}
export function topUpBudgetEstimate(estimate: TransactionFeeEstimate): TransactionFeeEstimate {
  const fees = estimate.distribution
  return {
    ...estimate,
    // A standalone top-up adds budget and price caps to the existing schedule.
    // Supplying the original appeal/rotation schedule attempts to extend it.
    distribution: createTopUpFeesDistribution({
      executionBudgetPerRound: fees.executionBudgetPerRound,
      totalMessageFees: fees.totalMessageFees,
      maxPriceGenPerTimeUnit: fees.maxPriceGenPerTimeUnit,
      storageFeeMaxGasPrice: fees.storageFeeMaxGasPrice,
      receiptFeeMaxGasPrice: fees.receiptFeeMaxGasPrice
    })
  }
}
/** Recovery settlement is independent of the original contract outcome. */
export async function refreshRecoveryReceipts(
  transaction: TransactionRecord,
  request: typeof rpcRequest = rpcRequest
): Promise<TransactionRecord> {
  if (!transaction.recoveryHashes?.length) return transaction
  const recoveryHashes = []
  for (const recovery of transaction.recoveryHashes) {
    if (recovery.status === 'confirmed' || recovery.status === 'failed') {
      recoveryHashes.push(recovery)
      continue
    }
    try {
      const receipt = record(
        await request(NETWORKS[transaction.networkId].rpcUrl, 'eth_getTransactionReceipt', [
          recovery.hash
        ])
      )
      if (
        typeof receipt.transactionHash !== 'string' ||
        receipt.transactionHash.toLowerCase() !== recovery.hash.toLowerCase() ||
        typeof receipt.from !== 'string' ||
        receipt.from.toLowerCase() !== transaction.account.toLowerCase() ||
        !['0x0', '0x1'].includes(String(receipt.status))
      ) {
        recoveryHashes.push({ ...recovery, status: 'submitted' as const })
        continue
      }
      recoveryHashes.push({
        ...recovery,
        status: receipt.status === '0x1' ? ('confirmed' as const) : ('failed' as const),
        ...(receipt.status === '0x0'
          ? {
              error:
                typeof receipt.revertReason === 'string'
                  ? receipt.revertReason.slice(0, 500)
                  : 'Recovery settlement reverted.'
            }
          : {})
      })
    } catch {
      recoveryHashes.push({ ...recovery, status: 'submitted' as const })
    }
  }
  const updated = { ...transaction, recoveryHashes, updatedAt: Date.now() }
  saveTransaction(updated)
  return updated
}
function topUpData(networkId: TransactionRecord['networkId'], hash: string, estimate: TransactionFeeEstimate) {
  const consensus = getSdkChain(networkId).consensusMainContract
  if (!consensus) throw new Error('The SDK does not provide a fee-management ABI.')
  return encodeFunctionData({
    abi: consensus.abi,
    functionName: 'topUpFees',
    args: [checkedHash(hash), createTopUpFeesDistribution(estimate.distribution)]
  })
}
export async function recoveryCapabilities(
  transaction: Pick<TransactionRecord, 'hash' | 'networkId' | 'account' | 'hashKind' | 'phase'>
): Promise<RecoveryCapabilities> {
  if (
    !isNetworkId(transaction.networkId) ||
    !NETWORKS[transaction.networkId].writeEnabled ||
    transaction.hashKind === 'settlement' ||
    ['finalized', 'failed', 'cancelled'].includes(transaction.phase)
  )
    return { cancel: false }
  const capability = await verifyNetwork(transaction.networkId)
  const client = await createReadClient(transaction.networkId)
  const current = await client.getTransaction({ hash: checkedHash(transaction.hash) })
  const sender = current.sender ?? current.from_address
  if (!sender || sender.toLowerCase() !== transaction.account.toLowerCase())
    throw new Error('Recovery requires a transaction with the recorded submitter.')
  const currentStatus =
    current.statusName ??
    (typeof current.status === 'number'
      ? transactionsStatusNumberToName[
          String(current.status) as keyof typeof transactionsStatusNumberToName
        ]
      : current.status)
  // Finality closes recovery even when execution details are not available.
  if (currentStatus === 'FINALIZED' || currentStatus === 'CANCELED') return { cancel: false }
  const result: RecoveryCapabilities = {
    cancel: Boolean(getSdkChain(transaction.networkId).isStudio && current.statusName === 'PENDING')
  }
  try {
    const lifecycle = await readWithDeadline(() =>
      client.advanced.getTransactionLifecycle({ hash: checkedHash(transaction.hash) })
    )
    if (
      lifecycle.decisionActive &&
      lifecycle.decisionId &&
      (await readWithDeadline(() => client.canAppeal({ txId: checkedHash(transaction.hash) })))
    ) {
      result.appealCharge = await readWithDeadline(() =>
        client.getAppealCharge({ txId: checkedHash(transaction.hash) })
      )
      result.decisionId = lifecycle.decisionId
    }
  } catch {
    /* An unknown appeal capability never enables the action. */
  }
  // Hosted Studio rejects standalone top-ups after a decided result even when
  // its generic gas simulation succeeds. An appeal uses its separate charge.
  if (
    getSdkChain(transaction.networkId).isStudio &&
    ['ACCEPTED', 'UNDETERMINED'].includes(current.statusName ?? '')
  )
    return result
  try {
    const estimate = topUpBudgetEstimate(
      await client.estimateTransactionFees(
        feeEstimateOptions(undefined, 'low', record(capability.feeConfig?.defaultFees).distribution)
      )
    )
    const consensus = client.chain.consensusMainContract
    if (!consensus) throw new Error('No consensus contract is configured.')
    await readWithDeadline(() =>
      client.estimateTransactionGas({
        from: checkedAddress(transaction.account),
        to: consensus.address,
        data: topUpData(transaction.networkId, transaction.hash, estimate),
        value: estimate.feeValue
      })
    )
    result.topUp = estimate
  } catch {
    /* Only a successful current simulation enables top-up. */
  }
  return result
}

export async function recoverTransaction(
  transaction: TransactionRecord,
  action: 'cancel' | 'appeal' | 'top-up',
  provider: WalletProvider,
  reviewQuote: ReviewQuote,
  signal?: AbortSignal
): Promise<TransactionRecord> {
  assertExecutionNetwork(transaction.networkId)
  let current = transaction
  await withWalletLock(async () => {
    signal?.throwIfAborted()
    const originalDeployment = (await verifyNetwork(transaction.networkId, signal))
      .deploymentFingerprint
    await prepareWallet(provider, transaction.networkId, transaction.account)
    let capabilities = await recoveryCapabilities(transaction)
    if (action === 'cancel') {
      if (!capabilities.cancel)
        throw new Error('Cancellation is not currently available for this transaction.')
      const messageHash = keccak256(
        concat([stringToBytes('cancel_transaction'), toBytes(transaction.hash)])
      )
      await assertWallet(provider, transaction.networkId, transaction.account)
      signal?.throwIfAborted()
      const signature: unknown = await provider.request({
        method: 'personal_sign',
        params: [messageHash, transaction.account]
      })
      if (typeof signature !== 'string')
        throw new Error('The wallet returned an invalid cancellation signature.')
      // Match the SDK cancellation protocol while using the selected connector,
      // rather than the SDK helper's global window.ethereum fallback.
      await rpcRequest(NETWORKS[transaction.networkId].rpcUrl, 'sim_cancelTransaction', [
        transaction.hash,
        signature
      ])
      return
    }
    const estimate = capabilities.topUp
    if (action === 'top-up' && !estimate)
      throw new Error('Top-up is not currently permitted by the live transaction simulation.')
    if (
      action === 'appeal' &&
      (capabilities.appealCharge === undefined || !capabilities.decisionId)
    )
      throw new Error('No appealable decision is currently available.')
    const quotedCharge = capabilities.appealCharge
    const quotedDecision = capabilities.decisionId
    const quote =
      action === 'top-up'
        ? {
            ...createFeeQuote(
              {
                kind: 'write',
                networkId: transaction.networkId,
                account: transaction.account,
                args: []
              },
              estimate!,
              'low',
              false,
              Date.now()
            ),
            recovery: 'top-up' as const,
            method: 'Top up protocol fees'
          }
        : {
            networkId: transaction.networkId,
            account: transaction.account,
            kind: 'write' as const,
            method: 'Appeal current decision',
            deposit: quotedCharge!.toString(),
            value: '0',
            source: 'network' as const,
            posture: 'low' as const,
            distribution: {},
            quotedAt: Date.now(),
            expiresAt: Date.now() + 60_000,
            policy: 'authoritative-appeal-charge',
            gasless: false,
            recovery: 'appeal' as const,
            decisionId: quotedDecision
          }
    const decision = await reviewQuote(quote)
    if (decision.action !== 'approve')
      throw new Error('Recovery review cancelled. No recovery transaction was submitted.')
    if (Date.now() > quote.expiresAt)
      throw new Error('The recovery quote expired. Check available actions again.')
    capabilities = await recoveryCapabilities(transaction)
    if ((await verifyNetwork(transaction.networkId)).deploymentFingerprint !== originalDeployment)
      throw new Error('The consensus deployment changed. Check recovery actions again.')
    if (
      action === 'appeal' &&
      (capabilities.decisionId !== quotedDecision || capabilities.appealCharge !== quotedCharge)
    )
      throw new Error('The active decision or appeal charge changed. Review a new quote.')
    if (
      action === 'top-up' &&
      (!capabilities.topUp ||
        capabilities.topUp.feeValue.toString() !== quote.deposit ||
        JSON.stringify(
          createFeeQuote(
            {
              kind: 'write',
              networkId: transaction.networkId,
              account: transaction.account,
              args: []
            },
            capabilities.topUp,
            'low',
            false,
            Date.now()
          ).distribution
        ) !== JSON.stringify(quote.distribution))
    )
      throw new Error('The top-up quote changed. Review a new quote.')
    const observed: WalletProvider = {
      ...provider,
      request: async (request) => {
        if (request.method !== 'eth_sendTransaction') return provider.request(request)
        signal?.throwIfAborted()
        await assertWallet(provider, transaction.networkId, transaction.account)
        if (Date.now() > quote.expiresAt)
          throw new Error('The recovery quote expired before signing.')
        if (action === 'appeal') {
          const submitted = record(Array.isArray(request.params) ? request.params[0] : null)
          if (typeof submitted.data !== 'string')
            throw new Error('The appeal transaction has no calldata.')
          const consensus = getSdkChain(transaction.networkId).consensusMainContract
          if (!consensus) throw new Error('No appeal ABI is configured.')
          const decoded = decodeFunctionData({
            abi: consensus.abi,
            data: submitted.data as `0x${string}`
          })
          if (
            decoded.functionName !== 'topUpAndSubmitAppeal' ||
            String(decoded.args?.[1]) !== quotedDecision
          )
            throw new Error('The appeal no longer targets the reviewed decision.')
        }
        const hash: unknown = await provider.request(request)
        if (typeof hash === 'string') {
          current = {
            ...current,
            updatedAt: Date.now(),
            recoveryHashes: [
              ...(current.recoveryHashes ?? []),
              { action, hash: checkedHash(hash), submittedAt: Date.now(), status: 'submitted' }
            ]
          }
          saveTransaction(current)
        }
        return hash
      }
    }
    const signer = await createSignerClientWithProvider(
      transaction.networkId,
      transaction.account,
      observed
    )
    try {
      if (action === 'appeal')
        await signer.appealTransaction({ txId: checkedHash(transaction.hash), value: quotedCharge })
      else
        await signer.topUpFees({
          txId: checkedHash(transaction.hash),
          distribution: estimate!.distribution,
          value: estimate!.feeValue
        })
    } catch (cause) {
      if ((current.recoveryHashes?.length ?? 0) === (transaction.recoveryHashes?.length ?? 0))
        throw cause
      current = {
        ...current,
        error:
          'A recovery hash was recorded, but confirmation was interrupted. Inspect that hash before requesting another recovery action.'
      }
      saveTransaction(current)
    }
  })
  current = await refreshRecoveryReceipts(current)
  const failed = current.recoveryHashes?.find((item) => item.status === 'failed')
  if (failed) {
    current = {
      ...current,
      error: `The ${failed.action} recovery transaction reverted (${failed.error ?? 'unknown reason'}). The original action has its own outcome.`
    }
    saveTransaction(current)
    return current
  }
  return refreshRecoveryReceipts(await trackTransaction(current, { signal }))
}
