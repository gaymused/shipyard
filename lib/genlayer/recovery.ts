import { createFeesDistribution, createTopUpFeesDistribution } from 'genlayer-js'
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
import { assertDeploymentClient, assertSelectedDeployment, verifyNetwork } from './capabilities'
import { readEnvironmentIdentity } from './environment'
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

type RecoveryConsensus = Awaited<ReturnType<typeof createSignerClientWithProvider>>['chain']['consensusMainContract']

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
      const network = NETWORKS[transaction.networkId]
      const verified = await verifyNetwork(transaction.networkId)
      assertSelectedDeployment(transaction.networkId, verified)
      if (transaction.deploymentId !== verified.deploymentId ||
          (transaction.deploymentFingerprint && transaction.deploymentFingerprint !== verified.deploymentFingerprint))
        throw new Error('Recovery deployment identity changed.')
      const reader = await createReadClient(transaction.networkId)
      assertDeploymentClient(transaction.networkId, verified, reader.chain)
      const endpoint = network.addressManager ? network.chainRpcUrl : network.rpcUrl
      const receipt = record(
        await request(endpoint, 'eth_getTransactionReceipt', [
          recovery.hash
        ])
      )
      if (
        typeof receipt.transactionHash !== 'string' ||
        receipt.transactionHash.toLowerCase() !== recovery.hash.toLowerCase() ||
        typeof receipt.from !== 'string' ||
        receipt.from.toLowerCase() !== transaction.account.toLowerCase() ||
        typeof receipt.to !== 'string' || receipt.to.toLowerCase() !== reader.chain.consensusMainContract?.address.toLowerCase() ||
        (receipt.status !== '0x0' && receipt.status !== '0x1')
      ) {
        recoveryHashes.push({ ...recovery, status: 'submitted' as const })
        continue
      }
      if (network.addressManager) {
        const quantity = (value: unknown): value is string => typeof value === 'string' && /^0x(?:0|[1-9a-f][0-9a-f]{0,63})$/i.test(value)
        if (!quantity(receipt.blockNumber) || !quantity(receipt.transactionIndex) ||
            typeof receipt.blockHash !== 'string' || !/^0x[0-9a-f]{64}$/i.test(receipt.blockHash))
          throw new Error('Recovery receipt inclusion is unavailable.')
        const block = record(await request(endpoint, 'eth_getBlockByNumber', [receipt.blockNumber, false]))
        const final = record(await request(endpoint, 'eth_getBlockByNumber', ['finalized', false]))
        const index = BigInt(receipt.transactionIndex)
        if (block.hash !== receipt.blockHash || block.number !== receipt.blockNumber ||
            !Array.isArray(block.transactions) || index >= BigInt(block.transactions.length) ||
            block.transactions[Number(index)] !== recovery.hash || !quantity(final.number) ||
            typeof final.hash !== 'string' || !/^0x[0-9a-f]{64}$/i.test(final.hash) || /^0x0+$/i.test(final.hash) ||
            BigInt(final.number) < BigInt(receipt.blockNumber) ||
            (final.number === receipt.blockNumber && final.hash !== receipt.blockHash))
          throw new Error('Recovery receipt inclusion is unresolved.')
        const again = record(await request(endpoint, 'eth_getBlockByNumber', [receipt.blockNumber, false]))
        if (again.hash !== block.hash || again.number !== block.number)
          throw new Error('Recovery receipt changed during verification.')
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
  transaction: Pick<TransactionRecord, 'hash' | 'networkId' | 'account' | 'hashKind' | 'phase' | 'deploymentId' | 'deploymentFingerprint'>
): Promise<RecoveryCapabilities> {
  if (
    !isNetworkId(transaction.networkId) ||
    !NETWORKS[transaction.networkId].writeEnabled ||
    transaction.hashKind === 'settlement' ||
    ['finalized', 'failed', 'cancelled'].includes(transaction.phase)
  )
    return { cancel: false }
  const capability = await verifyNetwork(transaction.networkId)
  assertSelectedDeployment(transaction.networkId, capability)
  if (transaction.deploymentId !== capability.deploymentId ||
      (transaction.deploymentFingerprint && transaction.deploymentFingerprint !== capability.deploymentFingerprint))
    throw new Error('The recorded recovery deployment changed.')
  const client = await createReadClient(transaction.networkId)
  assertDeploymentClient(transaction.networkId, capability, client.chain)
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
  submittedRecord: TransactionRecord,
  action: 'cancel' | 'appeal' | 'top-up',
  provider: WalletProvider,
  reviewQuote: ReviewQuote,
  signal?: AbortSignal
): Promise<TransactionRecord> {
  const transaction = { ...submittedRecord }
  assertExecutionNetwork(transaction.networkId)
  if (transaction.deploymentId !== NETWORKS[transaction.networkId].deploymentId)
    throw new Error('The recorded recovery deployment does not match the selected environment.')
  let current = transaction
  await withWalletLock(async () => {
    signal?.throwIfAborted()
    const originalDeployment = await verifyNetwork(transaction.networkId, signal)
    assertSelectedDeployment(transaction.networkId, originalDeployment)
    if (transaction.deploymentFingerprint &&
      transaction.deploymentFingerprint !== originalDeployment.deploymentFingerprint)
      throw new Error('The recorded consensus deployment changed. Keep the original hash for recovery.')
    const originalEnvironment = await readEnvironmentIdentity(transaction.networkId, originalDeployment, signal)
    const assertCurrentDeployment = async () => {
      const verified = await verifyNetwork(transaction.networkId, signal)
      assertSelectedDeployment(transaction.networkId, verified, originalDeployment)
      if ((await readEnvironmentIdentity(transaction.networkId, verified, signal)) !== originalEnvironment)
        throw new Error('The environment changed or reset. Check recovery actions again.')
      signal?.throwIfAborted()
    }
    await prepareWallet(provider, transaction.networkId, transaction.account)
    let capabilities = await recoveryCapabilities(transaction)
    if (action === 'cancel') {
      if (!capabilities.cancel)
        throw new Error('Cancellation is not currently available for this transaction.')
      const messageHash = keccak256(
        concat([stringToBytes('cancel_transaction'), toBytes(transaction.hash)])
      )
      await assertCurrentDeployment()
      await assertWallet(provider, transaction.networkId, transaction.account)
      signal?.throwIfAborted()
      const signature: unknown = await provider.request({
        method: 'personal_sign',
        params: [messageHash, transaction.account]
      })
      if (typeof signature !== 'string')
        throw new Error('The wallet returned an invalid cancellation signature.')
      await assertCurrentDeployment()
      // Match the SDK cancellation protocol while using the selected connector,
      // rather than the SDK helper's global window.ethereum fallback.
      await rpcRequest(NETWORKS[transaction.networkId].rpcUrl, 'sim_cancelTransaction', [
        transaction.hash,
        signature
      ], signal)
      return
    }
    const estimate = capabilities.topUp && structuredClone(capabilities.topUp)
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
    const decision = await reviewQuote(structuredClone({
      ...quote,
      deploymentId: originalDeployment.deploymentId,
      deploymentFingerprint: originalDeployment.deploymentFingerprint
    }))
    if (decision.action !== 'approve')
      throw new Error('Recovery review cancelled. No recovery transaction was submitted.')
    if (Date.now() > quote.expiresAt)
      throw new Error('The recovery quote expired. Check available actions again.')
    capabilities = await recoveryCapabilities(transaction)
    await assertCurrentDeployment()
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
    let signerConsensus: RecoveryConsensus
    const observed: WalletProvider = {
      ...provider,
      request: async (request) => {
        if (request.method !== 'eth_sendTransaction') return provider.request(request)
        signal?.throwIfAborted()
        await assertCurrentDeployment()
        await assertWallet(provider, transaction.networkId, transaction.account)
        signal?.throwIfAborted()
        if (Date.now() > quote.expiresAt)
          throw new Error('The recovery quote expired before signing.')
        const submitted = record(Array.isArray(request.params) ? request.params[0] : null)
        if (!signerConsensus || typeof submitted.to !== 'string' ||
          submitted.to.toLowerCase() !== signerConsensus.address.toLowerCase() ||
          typeof submitted.from !== 'string' || submitted.from.toLowerCase() !== transaction.account.toLowerCase())
          throw new Error('The recovery transaction does not match the reviewed consensus target or account.')
        const value = submitted.value ?? '0x0'
        if (typeof value !== 'string' || !/^0x[0-9a-f]{1,64}$/i.test(value) || BigInt(value) !== BigInt(quote.deposit))
          throw new Error('The recovery transaction does not match the reviewed deposit.')
        if (action === 'appeal') {
          if (typeof submitted.data !== 'string')
            throw new Error('The appeal transaction has no calldata.')
          const decoded = decodeFunctionData({
            abi: signerConsensus.abi,
            data: submitted.data as `0x${string}`
          })
          if (
            decoded.functionName !== 'topUpAndSubmitAppeal' ||
            String(decoded.args?.[0]).toLowerCase() !== transaction.hash.toLowerCase() ||
            String(decoded.args?.[1]) !== quotedDecision
          )
            throw new Error('The appeal no longer targets the reviewed decision.')
          const expected = encodeFunctionData({
            abi: signerConsensus.abi, functionName: 'topUpAndSubmitAppeal',
            args: [checkedHash(transaction.hash), quotedDecision as `0x${string}`, createFeesDistribution({})]
          })
          if (submitted.data.toLowerCase() !== expected.toLowerCase())
            throw new Error('The appeal fee allocation changed after review.')
        } else if (typeof submitted.data !== 'string' ||
          submitted.data.toLowerCase() !== topUpData(transaction.networkId, transaction.hash, estimate!).toLowerCase())
          throw new Error('The top-up transaction does not match the reviewed transaction and fee distribution.')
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
    assertDeploymentClient(transaction.networkId, originalDeployment, signer.chain)
    signerConsensus = signer.chain.consensusMainContract
    if (!signerConsensus) throw new Error('No recovery consensus contract is configured.')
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
