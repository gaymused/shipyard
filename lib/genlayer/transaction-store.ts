import type { NetworkId } from '@/types'
import { isNetworkId, NETWORKS } from './networks'

export type TransactionPhase =
  | 'submitted'
  | 'queued'
  | 'executing'
  | 'decided'
  | 'finalized'
  | 'failed'
  | 'cancelled'
  | 'unresolved'
export interface StoredFeeQuote {
  deposit: string
  value: string
  source: 'profile' | 'network'
  posture: 'low' | 'standard' | 'high'
  distribution: Record<string, string | string[]>
}
export interface TransactionRecord {
  version: 1
  id: string
  hash: `0x${string}`
  hashKind?: 'genlayer' | 'settlement'
  settlementHash?: `0x${string}`
  networkId: NetworkId
  deploymentId: string
  deploymentFingerprint?: string
  account: string
  kind: 'deploy' | 'write'
  contractName?: string
  contractAddress?: string
  method?: string
  createdAt: number
  updatedAt: number
  phase: TransactionPhase
  statusName?: string
  executionResultName?: string
  consensusOutcome?: 'accepted' | 'undetermined' | 'validators-timeout' | 'leader-timeout'
  queuePosition?: string
  successful: boolean
  error?: string
  fees: StoredFeeQuote
  consumedFees?: string
  refundedFees?: string
  recoveryHashes?: Array<{
    action: string
    hash: string
    submittedAt: number
    status?: 'submitted' | 'confirmed' | 'failed'
    error?: string
  }>
  provenance?: 'browser-submission' | 'imported-archive'
}
export const TRANSACTION_STORAGE_KEY = 'shipyard:transactions:v1'
export const TRANSACTION_EVENT = 'shipyard:transactions-updated'
const terminal = new Set<TransactionPhase>(['finalized', 'failed', 'cancelled'])
export const isTerminalTransaction = (item: TransactionRecord) => terminal.has(item.phase)
export const transactionKey = (
  networkId: NetworkId,
  hash: string,
  hashKind: 'genlayer' | 'settlement' = 'genlayer'
) =>
  `${NETWORKS[networkId].deploymentId}:${hashKind === 'settlement' ? 'settlement:' : ''}${hash.toLowerCase()}`

export function validTransactionRecord(value: unknown): value is TransactionRecord {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<TransactionRecord>
  const network = item.networkId
  return (
    isNetworkId(network) &&
    typeof item.hash === 'string' &&
    /^0x[0-9a-f]{64}$/i.test(item.hash) &&
    item.version === 1 &&
    item.id === transactionKey(network, item.hash, item.hashKind) &&
    item.deploymentId === NETWORKS[network].deploymentId &&
    (item.deploymentFingerprint === undefined ||
      (typeof item.deploymentFingerprint === 'string' && item.deploymentFingerprint.length > 0 &&
        item.deploymentFingerprint.length <= 512)) &&
    typeof item.account === 'string' &&
    /^0x[0-9a-f]{40}$/i.test(item.account) &&
    typeof item.createdAt === 'number' &&
    item.createdAt > 0 &&
    Number.isFinite(item.createdAt) &&
    typeof item.updatedAt === 'number' &&
    item.updatedAt > 0 &&
    Number.isFinite(item.updatedAt) &&
    (item.kind === 'deploy' || item.kind === 'write') &&
    typeof item.successful === 'boolean' &&
    (item.consensusOutcome === undefined ||
      ['accepted', 'undetermined', 'validators-timeout', 'leader-timeout'].includes(
        item.consensusOutcome
      )) &&
    (item.hashKind === undefined ||
      item.hashKind === 'genlayer' ||
      item.hashKind === 'settlement') &&
    (item.consumedFees === undefined ||
      (typeof item.consumedFees === 'string' && /^\d{1,78}$/.test(item.consumedFees))) &&
    (item.refundedFees === undefined ||
      (typeof item.refundedFees === 'string' && /^\d{1,78}$/.test(item.refundedFees))) &&
    (item.recoveryHashes === undefined ||
      (Array.isArray(item.recoveryHashes) &&
        item.recoveryHashes.length <= 100 &&
        item.recoveryHashes.every(
          (recovery) =>
            recovery &&
            typeof recovery.hash === 'string' &&
            /^0x[0-9a-f]{64}$/i.test(recovery.hash) &&
            typeof recovery.action === 'string' &&
            recovery.action.length <= 100 &&
            (recovery.status === undefined ||
              ['submitted', 'confirmed', 'failed'].includes(recovery.status)) &&
            (recovery.error === undefined ||
              (typeof recovery.error === 'string' && recovery.error.length <= 500)) &&
            Number.isFinite(recovery.submittedAt)
        ))) &&
    typeof item.phase === 'string' &&
    [
      'submitted',
      'queued',
      'executing',
      'decided',
      'finalized',
      'failed',
      'cancelled',
      'unresolved'
    ].includes(item.phase) &&
    (item.contractAddress === undefined ||
      (typeof item.contractAddress === 'string' &&
        /^0x[0-9a-f]{40}$/i.test(item.contractAddress))) &&
    (item.contractName === undefined ||
      (typeof item.contractName === 'string' && item.contractName.length <= 200)) &&
    (item.method === undefined || (typeof item.method === 'string' && item.method.length <= 200)) &&
    Boolean(
      item.fees &&
        typeof item.fees.deposit === 'string' &&
        /^\d{1,78}$/.test(item.fees.deposit) &&
        typeof item.fees.value === 'string' &&
        /^\d{1,78}$/.test(item.fees.value)
    )
  )
}

export function removeTransaction(id: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      TRANSACTION_STORAGE_KEY,
      JSON.stringify(readTransactions().filter((item) => item.id !== id))
    )
    window.dispatchEvent(new Event(TRANSACTION_EVENT))
  } catch {
    /* Keep both recoverable records if storage is unavailable. */
  }
}

export function readTransactions(storage?: Pick<Storage, 'getItem'>): TransactionRecord[] {
  try {
    const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined)
    const text = target?.getItem(TRANSACTION_STORAGE_KEY) ?? '[]'
    if (text.length > 8_388_608) return []
    const parsed: unknown = JSON.parse(text)
    if (!Array.isArray(parsed)) return []
    return parsed
      .slice(0, 2200)
      .filter(validTransactionRecord)
      .map((item) =>
        item.successful && item.phase === 'finalized' && item.consensusOutcome !== 'accepted'
          ? {
              ...item,
              phase: 'unresolved' as const,
              successful: false,
              error:
                'This saved outcome predates explicit consensus checks. Resume tracking to obtain current evidence; its transaction identity is preserved.'
            }
          : item
      )
  } catch {
    return []
  }
}

export function saveTransaction(
  item: TransactionRecord,
  storage?: Pick<Storage, 'getItem' | 'setItem'>
): void {
  if (!validTransactionRecord(item)) throw new Error('The transaction record is invalid.')
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined)
  if (!target) return
  const records = readTransactions(target).filter((existing) => existing.id !== item.id)
  records.unshift(item)
  const pending = records.filter((existing) => !isTerminalTransaction(existing))
  const complete = records.filter(isTerminalTransaction).slice(0, 200)
  if (pending.length + complete.length > 2200)
    throw new Error(
      'Browser transaction storage reached its record limit. Save the submitted identity and export your archive.'
    )
  target.setItem(TRANSACTION_STORAGE_KEY, JSON.stringify([...pending, ...complete]))
  if (item.kind === 'deploy' && item.successful && item.contractAddress) {
    let history: Array<{ address: string; network: string; txHash?: string }> = []
    try {
      const parsed: unknown = JSON.parse(target.getItem('gendeploy:deployments') ?? '[]')
      if (Array.isArray(parsed)) history = parsed
    } catch {
      /* Preserve the confirmed transaction independently. */
    }
    const deployment = {
      address: item.contractAddress,
      contractName: item.contractName ?? 'Contract',
      network: item.networkId,
      deployedAt: item.createdAt,
      txHash: item.hash
    }
    target.setItem(
      'gendeploy:deployments',
      JSON.stringify(
        [
          deployment,
          ...history.filter(
            (row) =>
              !(
                row.network === item.networkId &&
                row.address?.toLowerCase() === item.contractAddress?.toLowerCase()
              )
          )
        ].slice(0, 200)
      )
    )
    const source = target.getItem(`shipyard:transaction-source:${item.id}`)
    if (source)
      target.setItem(
        `shipyard:source:${item.networkId}:${item.contractAddress.toLowerCase()}`,
        source
      )
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(TRANSACTION_EVENT))
}
