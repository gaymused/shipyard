import 'server-only'
import { isAddress } from 'viem'
import { consensusOutcome, hasAcceptedExecution } from '@/lib/genlayer/execution'
import { transactionsStatusNumberToName, executionResultNumberToName } from 'genlayer-js/types'
import { createReadClient, checkedHash } from '@/lib/genlayer/client'
import { verifyNetwork } from '@/lib/genlayer/capabilities'
import { NETWORKS } from '@/lib/genlayer/networks'
import { rpcRequest, record } from '@/lib/genlayer/rpc'
import { exactSourceHash, type EnvironmentEvidence } from './evidence'
import type { NetworkId } from '@/types'
import type { TransactionPhase } from '@/lib/genlayer/transaction-store'
import { observedMethod, receiptDetails, type ReceiptDetails } from './receipt-details'

export type WriteEvidence = {
  environment_id: string
  tx_id: string
  sender: string
  kind: 'write'
  address: string
  method: string | null
  phase: TransactionPhase
  successful: boolean
  execution_result: string | null
  consensus_outcome?: 'accepted' | 'undetermined' | 'validators-timeout' | 'leader-timeout' | null
  chain_created_at: string | null
}
type Dependencies = {
  reader: typeof createReadClient
  verify: typeof verifyNetwork
  rpc: typeof rpcRequest
}
export async function inspectWrite(
  network: NetworkId,
  hash: string,
  overrides: Partial<Dependencies> = {}
): Promise<
  | {
      status: 'observed'
      environment: EnvironmentEvidence
      evidence: WriteEvidence
      receipt: ReceiptDetails
    }
  | { status: 'pending' | 'rejected'; reason: string }
> {
  const id = checkedHash(hash).toLowerCase(),
    deps = { reader: createReadClient, verify: verifyNetwork, rpc: rpcRequest, ...overrides }
  try {
    const capability = await deps.verify(network)
    const tx = await (await deps.reader(network)).getTransaction({ hash: checkedHash(id) })
    const raw = record(tx),
      data = record(raw.data),
      decoded = tx.txDataDecoded
    const studio =
      (network === 'studionet' || network === 'studio-dev') &&
      raw.typeHex === 2 &&
      typeof raw.hash === 'string' &&
      raw.hash.toLowerCase() === id
    const sdk = decoded && decoded.type === 'call' && 'callData' in decoded
    if (!studio && !sdk)
      return {
        status: 'rejected',
        reason: 'This transaction has no qualified contract-write representation.'
      }
    const address = tx.recipient ?? tx.to_address,
      sender = tx.sender ?? tx.from_address
    if (typeof address !== 'string' || !isAddress(address) || !sender || !isAddress(sender))
      return { status: 'pending', reason: 'The write target or sender is not available yet.' }
    const status =
      tx.statusName ??
      (typeof tx.status === 'number'
        ? transactionsStatusNumberToName[
            String(tx.status) as keyof typeof transactionsStatusNumberToName
          ]
        : tx.status)
    const execution =
      tx.txExecutionResultName ??
      (tx.txExecutionResult !== undefined
        ? executionResultNumberToName[
            String(tx.txExecutionResult) as keyof typeof executionResultNumberToName
          ]
        : undefined)
    let phase: TransactionPhase
    if (status === 'CANCELED') phase = 'cancelled'
    else if (status === 'FINALIZED')
      phase = hasAcceptedExecution(tx)
        ? 'finalized'
        : (consensusOutcome(tx) !== null && consensusOutcome(tx) !== 'accepted') ||
            [
              'FINISHED_WITH_ERROR',
              'TIMEOUT',
              'NONDET_DISAGREE',
              'DETERMINISTIC_VIOLATION'
            ].includes(execution ?? '')
          ? 'failed'
          : 'unresolved'
    else if (tx.lifecycle?.state === 'decided') phase = 'decided'
    else if (status === 'PENDING' || status === 'UNINITIALIZED')
      phase = Number(tx.queuePosition ?? 0) > 0 ? 'queued' : 'submitted'
    else if (status) phase = 'executing'
    else return { status: 'pending', reason: 'The current execution state is not available.' }
    const genesis = record(
      await deps.rpc(NETWORKS[network].rpcUrl, 'eth_getBlockByNumber', ['0x0', false])
    )
    if (typeof genesis.hash !== 'string' || !/^0x[0-9a-f]{64}$/i.test(genesis.hash))
      return { status: 'pending', reason: 'The environment identity is unavailable.' }
    const identity = `${network}:${await exactSourceHash(`${NETWORKS[network].deploymentId}\n${capability.deploymentFingerprint}\n${genesis.hash.toLowerCase()}`)}`
    const method = observedMethod(sdk ? decoded.callData : record(data.calldata).readable)
    const stamp = raw.created_timestamp ?? raw.createdTimestamp ?? raw.created_at
    let timestamp: number =
      typeof stamp === 'number'
        ? stamp
        : typeof stamp === 'string' && /^\d+$/.test(stamp)
          ? Number(stamp)
          : typeof stamp === 'string'
            ? Date.parse(stamp)
            : NaN
    if (Number.isFinite(timestamp) && timestamp < 1e12) timestamp *= 1000
    const chain_created_at =
      Number.isFinite(timestamp) && timestamp > 0 && timestamp <= Date.now() + 300000
        ? new Date(timestamp).toISOString()
        : null
    return {
      status: 'observed',
      receipt: receiptDetails(tx),
      environment: {
        identity,
        network,
        chain_id: capability.chainId,
        genesis_hash: genesis.hash.toLowerCase(),
        consensus_fingerprint: capability.deploymentFingerprint,
        reset_identity: null,
        resets_expected: !!NETWORKS[network].resetsExpected
      },
      evidence: {
        environment_id: identity,
        tx_id: id,
        sender: sender.toLowerCase(),
        kind: 'write',
        address: address.toLowerCase(),
        method,
        phase,
        successful: phase === 'finalized' && hasAcceptedExecution(tx),
        execution_result: execution ?? null,
        consensus_outcome: consensusOutcome(tx),
        chain_created_at
      }
    }
  } catch {
    return {
      status: 'pending',
      reason:
        'Write evidence could not be read. Keep the browser reference and retry the read later.'
    }
  }
}
