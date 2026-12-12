import { NETWORKS } from './networks'
import {
  readTransactions,
  TRANSACTION_EVENT,
  TRANSACTION_STORAGE_KEY,
  validTransactionRecord,
  type TransactionRecord,
} from './transaction-store'

export function parseTransactionArchive(text: string, now = Date.now()): TransactionRecord[] {
  if (text.length > 2_097_152 || new TextEncoder().encode(text).byteLength > 2_097_152)
    throw new Error('The archive exceeds the 2 MiB import limit.')
  const value: unknown = JSON.parse(text)
  if (!value || typeof value !== 'object') throw new Error('Choose a Shipyard transaction archive.')
  const archive = value as Record<string, unknown>
  if (
    archive.kind !== 'shipyard-transactions' ||
    archive.version !== 1 ||
    !Array.isArray(archive.records) ||
    archive.records.length > 500
  )
    throw new Error(
      'The archive format or record count is unsupported. Import up to 500 records at once.'
    )
  const seen = new Set<string>()
  return archive.records.map((entry): TransactionRecord => {
    if (!validTransactionRecord(entry) || seen.has(entry.id))
      throw new Error('The archive contains an invalid or duplicate transaction identity.')
    seen.add(entry.id)
    // Import only identity and bounded local observations. Terminal claims,
    // accounting, recovery actions, and deployment addresses require fresh RPC
    // evidence and are deliberately excluded from the imported record.
    return {
      version: 1,
      id: entry.id,
      hash: entry.hash,
      hashKind: entry.hashKind ?? 'genlayer',
      networkId: entry.networkId,
      deploymentId: NETWORKS[entry.networkId].deploymentId,
      account: entry.account.toLowerCase(),
      kind: entry.kind,
      ...(entry.contractName ? { contractName: entry.contractName } : {}),
      ...(entry.kind === 'write' && entry.contractAddress
        ? { contractAddress: entry.contractAddress }
        : {}),
      ...(entry.method ? { method: entry.method } : {}),
      createdAt: Math.min(entry.createdAt, now),
      updatedAt: now,
      phase: 'unresolved',
      successful: false,
      provenance: 'imported-archive',
      fees: {
        deposit: entry.fees.deposit,
        value: entry.fees.value,
        source: 'network',
        posture: 'low',
        distribution: {},
      },
      error:
        'Imported browser reference. Resume tracking to obtain current execution and settlement evidence.',
    }
  })
}

export function importTransactionArchive(
  records: TransactionRecord[],
  storage?: Pick<Storage, 'getItem' | 'setItem'>
): { imported: number; existing: number } {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined)
  if (!target) throw new Error('Browser storage is unavailable.')
  const current = readTransactions(target),
    ids = new Set(current.map((item) => item.id))
  const added = records.filter((item) => !ids.has(item.id))
  if (current.length + added.length > 2200)
    throw new Error(
      'The browser record limit would be exceeded. Export your records before changing archives.'
    )
  target.setItem(TRANSACTION_STORAGE_KEY, JSON.stringify([...current, ...added]))
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(TRANSACTION_EVENT))
  return { imported: added.length, existing: records.length - added.length }
}
