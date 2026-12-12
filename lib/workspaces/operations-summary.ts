import { readReceiptDetails } from '@/lib/records/receipt-details'

type Observation = {
  environment_id: string
  tx_id: string
  phase: string
  successful: boolean
  observed_at: string
}
/** This summarizes an explicitly bounded observation set, never network totals. */
export function operationsSummary(
  transactions: Observation[],
  snapshots: {
    environment_id: string
    tx_id: string
    phase: string
    details: unknown
    observed_at: string
  }[]
) {
  const known = new Map(transactions.map((tx) => [`${tx.environment_id}:${tx.tx_id}`, tx]))
  const retained = new Map<string, ReturnType<typeof readReceiptDetails>>()
  for (const snapshot of [...snapshots].sort(
    (a, b) => Date.parse(b.observed_at) - Date.parse(a.observed_at)
  )) {
    const key = `${snapshot.environment_id}:${snapshot.tx_id}`,
      tx = known.get(key)
    if (tx && snapshot.phase === tx.phase && !retained.has(key))
      retained.set(key, readReceiptDetails(snapshot.details))
  }
  const phases: Record<string, number> = {}
  let deposited = 0n,
    consumed = 0n,
    refunded = 0n,
    settled = 0
  for (const tx of known.values()) {
    phases[tx.phase] = (phases[tx.phase] ?? 0) + 1
    const fees = retained.get(`${tx.environment_id}:${tx.tx_id}`)?.fees
    if (fees) {
      settled++
      deposited += BigInt(fees.deposited)
      consumed += BigInt(fees.consumed)
      refunded += BigInt(fees.refunded)
    }
  }
  return {
    observations: known.size,
    phases,
    settlement: {
      covered: settled,
      missing: known.size - settled,
      deposited: settled ? deposited.toString() : null,
      consumed: settled ? consumed.toString() : null,
      refunded: settled ? refunded.toString() : null,
      unit: 'GEN base units (10^18 per GEN)',
      scope:
        'Aggregate exact supported settlement across all contributors for the covered recorded observations. Excludes transferred value and wallet gas. No individual refund attribution.'
    },
    scope:
      'Up to 100 latest server-recorded workspace observations. Counts are not network totals. Queue and execution states can be stale; an observation refresh does not submit a transaction.'
  }
}
