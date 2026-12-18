import { consensusOutcome, hasAcceptedExecution } from './execution'
import { keccak256, toHex, decodeEventLog, isAddress, zeroAddress } from 'viem'
import { getSdkChain } from './chains'
import { transactionsStatusNumberToName, executionResultNumberToName } from 'genlayer-js/types'
import type {
  CalldataEncodable,
  GenLayerTransaction,
  TransactionFeeEstimate
} from 'genlayer-js/types'
import {
  createReadClient,
  createSignerClientWithProvider,
  checkedAddress,
  checkedHash,
  type GenLayerClient
} from './client'
import { assertDeploymentClient, assertSelectedDeployment, verifyNetwork, type NetworkCapabilities } from './capabilities'
import { readEnvironmentIdentity } from './environment'
import { asWalletProvider, withWalletLock, type WalletProvider } from './provider'
import {
  feeEstimateOptions,
  policyFingerprint,
  settledFeeAmounts,
  type FeePosture,
  type FeeProfileEntry
} from './fees'
import { assertExecutionNetwork, NETWORKS } from './networks'
import { record, rpcRequest } from './rpc'
import { encodeSchemaInvocation } from './schema'
import { checkJson } from './arguments'
import { inspectContractPackage } from './contract-package'
import {
  saveTransaction,
  removeTransaction,
  transactionKey,
  isTerminalTransaction,
  type StoredFeeQuote,
  type TransactionRecord
} from './transaction-store'
import type { NetworkId } from '@/types'

export interface FeeQuote extends StoredFeeQuote {
  networkId: NetworkId
  deploymentId?: string
  deploymentFingerprint?: string
  kind: 'deploy' | 'write'
  method?: string
  account?: string
  target?: string
  quotedAt: number
  expiresAt: number
  policy: string
  gasless: boolean
  profile?: FeeProfileEntry
  sourceHash?: string
  recovery?: 'appeal' | 'top-up'
  decisionId?: string
}
export type ReviewDecision =
  | { action: 'approve' }
  | { action: 'cancel' }
  | { action: 'revise'; profile?: FeeProfileEntry; posture: FeePosture }
export type ReviewQuote = (quote: FeeQuote) => Promise<ReviewDecision>
export interface TransactionIntent {
  expectedEnvironmentId?: string
  networkId: NetworkId
  account: string
  kind: 'deploy' | 'write'
  code?: string | Uint8Array
  contractName?: string
  address?: string
  method?: string
  args: CalldataEncodable[]
  kwargs?: Record<string, CalldataEncodable>
  value?: bigint
}
export interface TransactionOptions {
  provider: WalletProvider
  reviewQuote: ReviewQuote
  feeProfile?: FeeProfileEntry
  posture?: FeePosture
  onUpdate?: (transaction: TransactionRecord) => void
  signal?: AbortSignal
}
export interface TransactionDependencies {
  settlementRpc?: typeof rpcRequest
  environmentIdentity?: typeof readEnvironmentIdentity
  verify: typeof verifyNetwork
  signer: typeof createSignerClientWithProvider
  reader: typeof createReadClient
  receipt: (networkId: NetworkId, hash: string, signal?: AbortSignal) => Promise<unknown>
  persist: typeof saveTransaction
  now: () => number
  sleep: (milliseconds: number, signal?: AbortSignal) => Promise<void>
}
const dependencies: TransactionDependencies = {
  environmentIdentity: readEnvironmentIdentity,
  verify: verifyNetwork,
  signer: createSignerClientWithProvider,
  reader: createReadClient,
  receipt: (networkId, hash, signal) =>
    rpcRequest(NETWORKS[networkId].rpcUrl, 'eth_getTransactionReceipt', [hash], signal),
  persist: saveTransaction,
  now: Date.now,
  sleep: (milliseconds, signal) =>
    new Promise((resolve, reject) => {
      signal?.throwIfAborted()
      const abort = () => {
        clearTimeout(timer)
        reject(new Error('Tracking paused. The submitted transaction remains available.'))
      }
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', abort)
        resolve()
      }, milliseconds)
      signal?.addEventListener('abort', abort, { once: true })
    })
}

function feeSummary(estimate: TransactionFeeEstimate): StoredFeeQuote['distribution'] {
  return Object.fromEntries(
    Object.entries(estimate.distribution).map(([name, value]) => [
      name,
      Array.isArray(value) ? value.map(String) : String(value)
    ])
  )
}
export function createFeeQuote(
  intent: TransactionIntent,
  estimate: TransactionFeeEstimate,
  posture: FeePosture,
  measured: boolean,
  now: number
): FeeQuote {
  return {
    networkId: intent.networkId,
    kind: intent.kind,
    method: intent.method,
    account: intent.account,
    target: intent.address,
    deposit: estimate.feeValue.toString(),
    value: (intent.value ?? 0n).toString(),
    source: measured ? 'profile' : 'network',
    posture,
    distribution: feeSummary(estimate),
    quotedAt: now,
    expiresAt: now + 60_000,
    policy: policyFingerprint(estimate),
    gasless: !estimate.policy.enabled
  }
}
function quoteMatches(a: TransactionFeeEstimate, b: TransactionFeeEstimate): boolean {
  return (
    policyFingerprint(a) === policyFingerprint(b) &&
    a.feeValue === b.feeValue &&
    JSON.stringify(feeSummary(a)) === JSON.stringify(feeSummary(b))
  )
}
export async function prepareWallet(
  provider: WalletProvider,
  networkId: NetworkId,
  account: string
): Promise<void> {
  assertExecutionNetwork(networkId)
  const network = NETWORKS[networkId]
  const chain = await provider.request({ method: 'eth_chainId' })
  if (typeof chain !== 'string' || Number(BigInt(chain)) !== network.chainId) {
    try {
      await provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: `0x${network.chainId.toString(16)}` }]
      })
    } catch (error) {
      if (record(error).code !== 4902) throw error
      await provider.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: `0x${network.chainId.toString(16)}`,
            chainName: network.name,
            nativeCurrency: { name: 'GEN', symbol: 'GEN', decimals: 18 },
            rpcUrls: [network.chainRpcUrl],
            ...(network.explorerUrl ? { blockExplorerUrls: [network.explorerUrl] } : {})
          }
        ]
      })
      await provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: `0x${network.chainId.toString(16)}` }]
      })
    }
  }
  await assertWallet(provider, networkId, account)
}
export async function assertWallet(
  provider: WalletProvider,
  networkId: NetworkId,
  account: string
): Promise<void> {
  const chain = await provider.request({ method: 'eth_chainId' })
  const accounts = await provider.request({ method: 'eth_accounts' })
  if (typeof chain !== 'string' || Number(BigInt(chain)) !== NETWORKS[networkId].chainId)
    throw new Error('The wallet network changed. Review the transaction again.')
  if (
    !Array.isArray(accounts) ||
    typeof accounts[0] !== 'string' ||
    accounts[0].toLowerCase() !== account.toLowerCase()
  )
    throw new Error('The active wallet account changed. Review the transaction again.')
}

export function normalizeTransaction(
  previous: TransactionRecord,
  tx: GenLayerTransaction,
  now = Date.now()
): TransactionRecord {
  const statusName =
    tx.statusName ??
    (typeof tx.status === 'number'
      ? transactionsStatusNumberToName[
          String(tx.status) as keyof typeof transactionsStatusNumberToName
        ]
      : tx.status)
  const executionResultName =
    tx.txExecutionResultName ??
    (tx.txExecutionResult !== undefined
      ? executionResultNumberToName[
          String(tx.txExecutionResult) as keyof typeof executionResultNumberToName
        ]
      : undefined)
  let phase: TransactionRecord['phase'] = 'executing'
  const outcome = consensusOutcome(tx)
  const consensusFailed = outcome !== null && outcome !== 'accepted'
  if (statusName === 'CANCELED') phase = 'cancelled'
  else if (statusName === 'FINALIZED')
    phase = hasAcceptedExecution(tx)
      ? 'finalized'
      : consensusFailed ||
          ['FINISHED_WITH_ERROR', 'TIMEOUT', 'NONDET_DISAGREE', 'DETERMINISTIC_VIOLATION'].includes(
            executionResultName ?? ''
          )
        ? 'failed'
        : 'unresolved'
  else if (tx.lifecycle.state === 'decided') phase = 'decided'
  else if (statusName === 'PENDING' || statusName === 'UNINITIALIZED')
    phase = Number(tx.queuePosition ?? 0) > 0 ? 'queued' : 'submitted'
  const decoded = tx.txDataDecoded
  const candidate =
    previous.kind === 'deploy'
      ? ((decoded && 'contractAddress' in decoded ? decoded.contractAddress : undefined) ??
        tx.recipient ??
        tx.to_address ??
        previous.contractAddress)
      : previous.contractAddress
  const contractAddress =
    candidate && isAddress(candidate) && candidate.toLowerCase() !== zeroAddress
      ? candidate
      : undefined
  const missingAddress = phase === 'finalized' && previous.kind === 'deploy' && !contractAddress
  const missingExecution = phase === 'unresolved' && statusName === 'FINALIZED'
  if (missingAddress) phase = 'unresolved'
  return {
    ...previous,
    phase,
    statusName,
    executionResultName,
    consensusOutcome: outcome ?? undefined,
    updatedAt: now,
    ...settledFeeAmounts(record(tx).data),
    successful: phase === 'finalized' && hasAcceptedExecution(tx),
    contractAddress,
    queuePosition: tx.queuePosition,
    error: missingExecution
      ? 'The protocol finalized, but accepted consensus and a supported execution result have not both been established. Resume tracking before treating this action as complete.'
      : missingAddress
        ? 'Execution finalized, but the RPC has not supplied a valid deployment address. Resume tracking before using this deployment.'
        : phase === 'failed'
          ? consensusFailed
            ? `The protocol finalized with consensus outcome ${outcome}. The proposed contract state was not accepted.`
            : `Execution did not succeed (${executionResultName ?? 'execution result unavailable'}).`
          : undefined
  }
}

function publish(
  item: TransactionRecord,
  options: Pick<TransactionOptions, 'onUpdate'>,
  deps: TransactionDependencies
): TransactionRecord {
  try {
    deps.persist(item)
  } catch {
    item = {
      ...item,
      error:
        'The transaction was submitted, but browser storage is unavailable. Save the transaction ID before leaving this page.'
    }
  }
  options.onUpdate?.(item)
  if (
    item.kind === 'deploy' &&
    item.networkId !== 'localnet' &&
    item.successful &&
    item.contractAddress &&
    typeof window !== 'undefined'
  ) {
    void fetch('/api/registry/record', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address: item.contractAddress,
        network: item.networkId,
        deployTx: item.hash
      }),
      keepalive: true
    }).catch(() => {})
  }
  return item
}

export async function trackTransaction(
  initial: TransactionRecord,
  options: Pick<TransactionOptions, 'onUpdate' | 'signal'> = {},
  overrides: Partial<TransactionDependencies> = {},
  attempts = 40
): Promise<TransactionRecord> {
  const deps = { ...dependencies, ...overrides }
  let current = structuredClone(initial)
  if (current.deploymentId && current.deploymentId !== NETWORKS[current.networkId].deploymentId)
    return { ...current, phase: 'unresolved', successful: false, error: 'The recorded consensus deployment does not match the selected environment.' }
  if (
    isTerminalTransaction(current) &&
    (!current.successful || current.consensusOutcome === 'accepted')
  )
    return current
  try {
    const verified = await deps.verify(current.networkId, options.signal)
    assertSelectedDeployment(current.networkId, verified)
    if ((current.deploymentId && current.deploymentId !== verified.deploymentId) ||
        (current.deploymentFingerprint && current.deploymentFingerprint !== verified.deploymentFingerprint))
      throw new Error('The recorded consensus deployment changed. Keep the original hash for recovery.')
    const client = await deps.reader(current.networkId)
    assertDeploymentClient(current.networkId, verified, client.chain)
    if (current.hashKind === 'settlement') {
      const settlementRpc = deps.settlementRpc ?? rpcRequest
      const settlementCall = (method: string, params: unknown[]) => settlementRpc(
        NETWORKS[current.networkId].chainRpcUrl, method, params, options.signal
      )
      const envelope = record(
        await settlementCall('eth_getTransactionReceipt', [current.hash])
      )
      const expectedConsensus = client.chain.consensusMainContract?.address
      const hash = (value: unknown): value is string => typeof value === 'string' && /^0x[0-9a-f]{64}$/i.test(value) && !/^0x0+$/i.test(value)
      const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
      if (!hash(envelope.transactionHash) || !same(envelope.transactionHash, current.hash) ||
          typeof envelope.from !== 'string' || !isAddress(envelope.from) || !same(envelope.from, current.account) ||
          !expectedConsensus || typeof envelope.to !== 'string' || !isAddress(envelope.to) || !same(envelope.to, expectedConsensus) ||
          (envelope.status !== '0x0' && envelope.status !== '0x1') || !hash(envelope.blockHash) ||
          typeof envelope.blockNumber !== 'string' || envelope.blockNumber.length > 66 || !/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(envelope.blockNumber) ||
          typeof envelope.transactionIndex !== 'string' || envelope.transactionIndex.length > 66 || !/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(envelope.transactionIndex))
        throw new Error('The settlement receipt identity is unresolved. Keep the original hash and resume later.')
      const block = record(await settlementCall('eth_getBlockByNumber', [envelope.blockNumber, false]))
      const index = BigInt(envelope.transactionIndex)
      if (!hash(block.hash) || !same(block.hash, envelope.blockHash) || block.number !== envelope.blockNumber ||
          !Array.isArray(block.transactions) || index >= BigInt(block.transactions.length) ||
          typeof block.transactions[Number(index)] !== 'string' || !same(block.transactions[Number(index)], current.hash))
        throw new Error('The settlement receipt is not in the canonical block. Keep the original hash and resume later.')
      const finalized = record(await settlementCall('eth_getBlockByNumber', ['finalized', false]))
      if (!hash(finalized.hash) || typeof finalized.number !== 'string' || finalized.number.length > 66 ||
          !/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(finalized.number) ||
          BigInt(finalized.number) < BigInt(envelope.blockNumber) ||
          (finalized.number === envelope.blockNumber && !same(finalized.hash, envelope.blockHash)))
        throw new Error('The settlement inclusion is not finalized. Keep the original hash and resume later.')
      if (envelope.status === '0x0') {
        const confirmation = record(await settlementCall('eth_getBlockByNumber', [envelope.blockNumber, false]))
        if (confirmation.hash !== block.hash || confirmation.number !== block.number)
          throw new Error('The settlement block changed during recovery. Keep the original hash and resume later.')
        return publish(
          {
            ...current,
            phase: 'failed',
            successful: false,
            updatedAt: deps.now(),
            error: 'The settlement transaction reverted before entering consensus.'
          },
          options,
          deps
        )
      }
      const chain = client.chain
      const fallback = [
        {
          type: 'event',
          name: 'CreatedTransaction',
          inputs: [
            { indexed: true, name: 'txId', type: 'bytes32' },
            { indexed: false, name: 'txSlot', type: 'uint256' }
          ]
        }
      ] as const
      const matches = new Map<string, string>()
      let invalidCreation = false
      const creationTopics = new Set([
        keccak256(toHex('NewTransaction(bytes32,address,address)')),
        keccak256(toHex('CreatedTransaction(bytes32,uint256)')),
      ])
      for (const rawLog of Array.isArray(envelope.logs) ? envelope.logs : []) {
        const log = record(rawLog)
        const creationCandidate = typeof log.address === 'string' &&
          log.address.toLowerCase() === chain.consensusMainContract?.address.toLowerCase() &&
          Array.isArray(log.topics) && typeof log.topics[0] === 'string' &&
          creationTopics.has(log.topics[0].toLowerCase() as `0x${string}`)
        let matched = false
        if (
          typeof log.address !== 'string' ||
          log.address.toLowerCase() !== chain.consensusMainContract?.address.toLowerCase() ||
          typeof log.data !== 'string' ||
          !Array.isArray(log.topics) ||
          !log.topics.length ||
          !log.topics.every((topic) => typeof topic === 'string' && /^0x[0-9a-f]{64}$/i.test(topic))
        )
        {
          if (creationCandidate) invalidCreation = true
          continue
        }
        for (const abi of [chain.consensusMainContract.abi, fallback]) {
          try {
            const decoded = decodeEventLog({
              abi,
              data: log.data as `0x${string}`,
              topics: log.topics as [`0x${string}`, ...`0x${string}`[]]
            })
            const args = record(decoded.args)
            if (
              ['NewTransaction', 'CreatedTransaction'].includes(decoded.eventName ?? '') &&
              hash(args.txId)
            ) {
              if (log.removed !== false || !hash(log.transactionHash) || !same(log.transactionHash, current.hash) ||
                  !hash(log.blockHash) || !same(log.blockHash, envelope.blockHash) ||
                  log.blockNumber !== envelope.blockNumber || log.transactionIndex !== envelope.transactionIndex) {
                invalidCreation = true
                break
              }
              const event = decoded.eventName!
              if (matches.has(event)) invalidCreation = true
              matches.set(event, args.txId.toLowerCase())
              matched = true
              break
            }
          } catch {
            /* Other receipt events do not identify the submitted action. */
          }
        }
        if (creationCandidate && !matched) invalidCreation = true
      }
      // Some deployments emit one event of each supported type for the same ID.
      const transactionIds = new Set(matches.values())
      if (invalidCreation || transactionIds.size !== 1)
        throw new Error(
          'The settlement receipt does not yet identify a GenLayer transaction. Keep this hash and resume later.'
        )
      const [resolved] = transactionIds
      const confirmedBlock = record(await settlementCall('eth_getBlockByNumber', [envelope.blockNumber, false]))
      if (confirmedBlock.hash !== block.hash || confirmedBlock.number !== block.number)
        throw new Error('The settlement block changed during recovery. Keep the original hash and resume later.')
      const oldId = current.id
      if (typeof window !== 'undefined') {
        try {
          const source = window.localStorage.getItem(`shipyard:transaction-source:${oldId}`)
          if (source)
            window.localStorage.setItem(
              `shipyard:transaction-source:${transactionKey(current.networkId, resolved)}`,
              source
            )
        } catch {
          /* Tracking remains available when source caching is unavailable. */
        }
      }
      const upgraded: TransactionRecord = {
          ...current,
          id: transactionKey(current.networkId, resolved),
          hash: checkedHash(resolved),
          hashKind: 'genlayer',
          settlementHash: current.hash,
          successful: false,
          phase: 'submitted',
        }
      // Persist the new identity before dropping its recoverable original. A
      // failed write must leave current bound to the original settlement hash.
      deps.persist(upgraded)
      current = publish(
        upgraded,
        options,
        { ...deps, persist: () => {} }
      )
      removeTransaction(oldId)
    }
    for (let attempt = 0; attempt < attempts; attempt++) {
      options.signal?.throwIfAborted()
      let tx: GenLayerTransaction
      try {
        tx = await client.getTransaction({ hash: checkedHash(current.hash) })
      } catch (cause) {
        if (getSdkChain(current.networkId).isStudio) {
          try {
            const receipt = record(
              await deps.receipt(current.networkId, current.hash, options.signal)
            )
            if (receipt.status === '0x0')
              return publish(
                {
                  ...current,
                  phase: 'failed',
                  successful: false,
                  statusName: 'SETTLEMENT_REVERTED',
                  updatedAt: deps.now(),
                  error: `The settlement transaction reverted before consensus${typeof receipt.revertReason === 'string' ? `: ${receipt.revertReason.slice(0, 240)}` : '.'}`
                },
                options,
                deps
              )
          } catch {
            /* An unavailable settlement receipt leaves the outcome unknown. */
          }
        }
        current = publish(
          {
            ...current,
            phase: 'unresolved',
            successful: false,
            updatedAt: deps.now(),
            error: `Confirmation is not available yet. The submitted identity is preserved. ${cause instanceof Error ? cause.message : 'Retrying the receipt read.'}`
          },
          options,
          deps
        )
        if (attempt === attempts - 1) return current
        await deps.sleep(3000, options.signal)
        continue
      }
      const sender = tx.sender ?? tx.from_address
      if (sender && sender.toLowerCase() !== current.account.toLowerCase())
        throw new Error('The returned transaction does not belong to the recorded submitter.')
      const returnedId = tx.txId ?? tx.hash
      if (returnedId && returnedId.toLowerCase() !== current.hash.toLowerCase())
        throw new Error('The RPC returned a different transaction identity.')
      current = publish(normalizeTransaction(current, tx, deps.now()), options, deps)
      if (isTerminalTransaction(current)) return current
      if (attempt < attempts - 1) await deps.sleep(3000, options.signal)
    }
    return publish(
      {
        ...current,
        phase: 'unresolved',
        updatedAt: deps.now(),
        successful: false,
        error:
          'Tracking paused before finalization. Resume this transaction instead of submitting it again.'
      },
      options,
      deps
    )
  } catch (error) {
    return publish(
      {
        ...current,
        phase: 'unresolved',
        updatedAt: deps.now(),
        successful: false,
        error:
          error instanceof Error
            ? error.message
            : 'The transaction outcome could not be read. Resume tracking later.'
      },
      options,
      deps
    )
  }
}

async function estimate(
  client: GenLayerClient,
  capabilities: NetworkCapabilities,
  profile: FeeProfileEntry | undefined,
  posture: FeePosture
) {
  return client.estimateTransactionFees(
    feeEstimateOptions(profile, posture, record(capabilities.feeConfig?.defaultFees).distribution)
  )
}

export async function executeTransaction(
  input: TransactionIntent,
  options: TransactionOptions,
  overrides: Partial<TransactionDependencies> = {}
): Promise<TransactionRecord> {
  assertExecutionNetwork(input.networkId)
  const deps = { ...dependencies, ...overrides }
  const intent = {
    ...input,
    code: input.code instanceof Uint8Array ? Uint8Array.from(input.code) : input.code,
    args: input.args.map(checkJson),
    kwargs: Object.fromEntries(
      Object.entries(input.kwargs ?? {}).map(([name, value]) => [name, checkJson(value)])
    )
  }
  checkedAddress(intent.account)
  if (intent.kind === 'write') {
    checkedAddress(intent.address ?? '')
    if (!intent.method?.trim()) throw new Error('A contract method is required.')
  } else {
    if (typeof intent.code === 'string') {
      if (!intent.code.trim()) throw new Error('Contract source is required.')
      if (new TextEncoder().encode(intent.code).byteLength > 131_072)
        throw new Error('Use the package workflow for source larger than 128 KiB.')
    } else if (intent.code instanceof Uint8Array) inspectContractPackage(intent.code)
    else throw new Error('Contract source or a validated package is required.')
  }
  if ((intent.value ?? 0n) < 0n) throw new Error('Transferred value cannot be negative.')
  if (!options.reviewQuote) throw new Error('Review the fee quote before signing.')
  const provider = asWalletProvider(options.provider)
  const submitted = await withWalletLock(async () => {
    let capabilities = await deps.verify(intent.networkId, options.signal)
    assertSelectedDeployment(intent.networkId, capabilities)
    const initialDeployment = { ...capabilities }
    const assertEnvironment = async () => {
      if (
        intent.expectedEnvironmentId &&
        (await (deps.environmentIdentity ?? readEnvironmentIdentity)(
          intent.networkId,
          capabilities,
          options.signal
        )) !== intent.expectedEnvironmentId
      )
        throw new Error(
          'This environment changed or reset. Reload the application and review its deployment before continuing.'
        )
    }
    await assertEnvironment()
    await prepareWallet(provider, intent.networkId, intent.account)
    let acceptedQuote: FeeQuote | undefined
    let captured: TransactionRecord | undefined
    const observedProvider: WalletProvider = {
      ...provider,
      request: async (request) => {
        if (request.method !== 'eth_sendTransaction') return provider.request(request)
        options.signal?.throwIfAborted()
        if (!acceptedQuote || deps.now() > acceptedQuote.expiresAt)
          throw new Error('The fee quote expired before wallet submission. Review a new quote.')
        capabilities = await deps.verify(intent.networkId, options.signal)
        assertSelectedDeployment(intent.networkId, capabilities, initialDeployment)
        assertDeploymentClient(intent.networkId, capabilities, client.chain)
        if (NETWORKS[intent.networkId].addressManager) {
          const transaction = record(Array.isArray(request.params) ? request.params[0] : undefined)
          const target = client.chain.consensusMainContract?.address
          if (!target || typeof transaction.to !== 'string' || transaction.to.toLowerCase() !== target.toLowerCase())
            throw new Error('The wallet request targets a different consensus deployment.')
        }
        await assertEnvironment()
        await assertWallet(provider, intent.networkId, intent.account)
        options.signal?.throwIfAborted()
        if (deps.now() > acceptedQuote.expiresAt)
          throw new Error('The fee quote expired before wallet submission. Review a new quote.')
        let result: unknown
        try {
          result = await provider.request(request)
        } catch (cause) {
          if (cause && typeof cause === 'object' && 'code' in cause && cause.code === 4100)
            throw new Error(
              'Your wallet has not authorized this account on the selected network. Open the connected wallet menu and renew wallet permissions, then review this action again. If necessary, disconnect this site in your wallet and reconnect.'
            )
          throw cause
        }
        if (typeof result === 'string') {
          const hash = checkedHash(result),
            now = deps.now()
          const hashKind = getSdkChain(intent.networkId).isStudio ? 'genlayer' : 'settlement'
          captured = publish(
            {
              version: 1,
              id: transactionKey(intent.networkId, hash, hashKind),
              hash,
              hashKind,
              settlementHash: hash,
              networkId: intent.networkId,
              deploymentId: NETWORKS[intent.networkId].deploymentId,
              deploymentFingerprint: initialDeployment.deploymentFingerprint,
              account: intent.account.toLowerCase(),
              kind: intent.kind,
              contractName: intent.contractName,
              contractAddress: intent.address,
              method: intent.method,
              createdAt: now,
              updatedAt: now,
              phase: 'submitted',
              successful: false,
              fees: acceptedQuote
            },
            options,
            deps
          )
          if (typeof intent.code === 'string' && typeof window !== 'undefined') {
            try {
              window.localStorage.setItem(`shipyard:transaction-source:${captured.id}`, intent.code)
            } catch {
              /* Keep the captured submission hash available. */
            }
          }
        }
        return result
      }
    }
    const client = await deps.signer(intent.networkId, intent.account, observedProvider)
    assertDeploymentClient(intent.networkId, initialDeployment, client.chain)
    if (intent.kind === 'write') {
      const schema = await client.getContractSchema(checkedAddress(intent.address!))
      if (!Object.hasOwn(schema.methods, intent.method!) || schema.methods[intent.method!].readonly)
        throw new Error('The selected method is not a public write method in the deployed schema.')
      const method = schema.methods[intent.method!]
      if ((intent.value ?? 0n) > 0n && !method.payable)
        throw new Error('This method does not accept transferred GEN.')
      const encoded = encodeSchemaInvocation(intent.args, intent.kwargs, method)
      intent.args = encoded.args
      intent.kwargs = encoded.kwargs
    }
    let profile = options.feeProfile,
      posture = options.posture ?? 'low'
    for (let attempt = 0; attempt < 10; attempt++) {
      options.signal?.throwIfAborted()
      const estimated = await estimate(client, capabilities, profile, posture)
      const sourceCode =
        intent.kind === 'deploy'
          ? intent.code
          : await client.getContractCodeBytes(checkedAddress(intent.address!))
      const quote = {
        ...createFeeQuote(intent, estimated, posture, Boolean(profile), deps.now()),
        deploymentId: initialDeployment.deploymentId,
        deploymentFingerprint: initialDeployment.deploymentFingerprint,
        profile,
        sourceHash: sourceCode ? keccak256(toHex(sourceCode)) : undefined
      }
      const decision = await options.reviewQuote(structuredClone(quote))
      if (decision.action === 'cancel')
        throw new Error('Transaction review cancelled. Nothing was submitted.')
      if (decision.action === 'revise') {
        profile = decision.profile
        posture = decision.posture
        continue
      }
      capabilities = await deps.verify(intent.networkId, options.signal)
      assertSelectedDeployment(intent.networkId, capabilities, initialDeployment)
      assertDeploymentClient(intent.networkId, capabilities, client.chain)
      await assertEnvironment()
      const live = await estimate(client, capabilities, profile, posture)
      if (deps.now() > quote.expiresAt || !quoteMatches(estimated, live)) continue
      await assertWallet(provider, intent.networkId, intent.account)
      options.signal?.throwIfAborted()
      const fees = {
        distribution: live.distribution,
        feeValue: live.feeValue,
        messageAllocations: live.messageAllocations
      }
      acceptedQuote = quote
      let rawHash: unknown
      try {
        rawHash =
          intent.kind === 'deploy'
            ? await client.deployContract({
                code: intent.code!,
                args: intent.args,
                kwargs: intent.kwargs,
                fees
              })
            : await client.writeContract({
                address: checkedAddress(intent.address!),
                functionName: intent.method!,
                args: intent.args,
                kwargs: intent.kwargs,
                value: intent.value ?? 0n,
                fees
              })
      } catch (cause) {
        if (captured) return captured
        throw cause
      }
      // SDK output does not replace canonical finalized settlement evidence.
      // Preserve the wallet-observed submission even for corrupt SDK responses.
      if (!getSdkChain(intent.networkId).isStudio) {
        if (captured) return captured
        throw new Error('The wallet submission hash was not recorded. Check your wallet activity before retrying.')
      }
      if (typeof rawHash !== 'string')
        throw new Error(
          'The SDK returned an unsupported submission result. Check your wallet activity before retrying.'
        )
      const hash = checkedHash(rawHash)
      const now = deps.now()
      if (typeof intent.code === 'string' && typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(
            `shipyard:transaction-source:${transactionKey(intent.networkId, hash)}`,
            intent.code
          )
        } catch {
          /* The transaction ID is still published independently below. */
        }
      }
      const submitted = publish(
        {
          version: 1,
          id: transactionKey(intent.networkId, hash),
          hash,
          hashKind: 'genlayer',
          settlementHash: captured?.settlementHash,
          networkId: intent.networkId,
          deploymentId: NETWORKS[intent.networkId].deploymentId,
          deploymentFingerprint: initialDeployment.deploymentFingerprint,
          account: intent.account.toLowerCase(),
          kind: intent.kind,
          contractName: intent.contractName,
          contractAddress: intent.address,
          method: intent.method,
          createdAt: now,
          updatedAt: now,
          phase: 'submitted',
          successful: false,
          fees: quote
        },
        options,
        deps
      )
      if (captured && captured.id !== submitted.id) removeTransaction(captured.id)
      return submitted
    }
    throw new Error(
      'The fee policy kept changing or quotes expired. Retry after the environment stabilizes.'
    )
  })
  return trackTransaction(submitted, options, deps)
}
