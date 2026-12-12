import { record } from '@/lib/genlayer/rpc'
import { readReceiptDetails } from './receipt-details'

export function decisionReceipt(
  transaction: Record<string, unknown>,
  environment: Record<string, unknown>,
  deployment?: Record<string, unknown> | null,
  snapshot?: Record<string, unknown> | null
) {
  const successful = transaction.phase === 'finalized' && transaction.successful === true
  const outcome = record(transaction.evidence).consensus_outcome
  const consensusOutcome =
    typeof outcome === 'string' &&
    ['accepted', 'undetermined', 'validators-timeout', 'leader-timeout'].includes(outcome)
      ? outcome
      : null
  const details =
    snapshot && snapshot.phase === transaction.phase ? readReceiptDetails(snapshot.details) : null
  const fees = details?.fees
  return {
    kind: 'shipyard-decision-receipt',
    version: 1,
    scope:
      'Recorded server observation of public protocol evidence. This snapshot does not establish current network availability or re-run a decision.',
    identity: {
      transactionId: transaction.tx_id,
      environmentId: transaction.environment_id,
      network: environment.network,
      chainId: environment.chain_id,
      sender: transaction.sender,
      target: transaction.address ?? null
    },
    action: { kind: transaction.kind, method: transaction.method ?? null },
    observation: {
      observedAt: transaction.observed_at,
      chainCreatedAt: transaction.chain_created_at ?? null,
      phase: transaction.phase,
      successful,
      executionResult: transaction.execution_result ?? null,
      consensusOutcome
    },
    source: deployment?.source_hash
      ? {
          sha256: deployment.source_hash,
          matched: deployment.source_matched === true,
          provenance: deployment.source_provenance,
          deploymentTransactionId: deployment.deploy_tx
        }
      : null,
    receiptObservation: details
      ? {
          observedAt: snapshot?.observed_at,
          sha256: snapshot?.digest,
          coverage:
            'Latest retained terminal receipt snapshot, with at most eight distinct snapshots per transaction. Original lifecycle evidence is preserved.'
        }
      : null,
    inputs: details?.inputs ?? null,
    result: details?.result ?? null,
    transferredValue: details?.transferredValue ?? null,
    fees: {
      deposited: fees?.deposited ?? null,
      consumed: fees?.consumed ?? null,
      refunded: fees?.refunded ?? null,
      scope: fees?.scope ?? null,
      reason: fees
        ? null
        : 'Settlement accounting was not persisted with this observation. No fee amount is inferred from status.'
    },
    recovery: {
      actions: [],
      checkHref:
        typeof transaction.environment_id === 'string' &&
        typeof transaction.tx_id === 'string' &&
        /^[a-z-]+:0x[0-9a-f]{64}$/.test(transaction.environment_id) &&
        /^0x[0-9a-f]{64}$/i.test(transaction.tx_id)
          ? `/api/receipts/recovery?environmentId=${encodeURIComponent(transaction.environment_id)}&hash=${encodeURIComponent(transaction.tx_id)}`
          : null,
      reason:
        'Eligibility for cancellation, appeal, or top-up requires current protocol evidence. This immutable observation does not authorize an action.'
    },
    missingEvidence: [
      ...(!details?.inputs
        ? ['Exact request calldata is unavailable or exceeds the 8 KiB receipt limit.']
        : []),
      ...(!details?.result
        ? [
            'Exact GenVM return bytes are unavailable, unsupported, or exceed the 8 KiB receipt limit.'
          ]
        : []),
      ...(!fees ? ['Supported exact fee settlement was not persisted in this record.'] : []),
      'Individual contributor refund attribution is not established by this receipt.',
      'Private validator reasoning is unavailable and is not reconstructed.'
    ],
    warnings: [
      ...(details?.result
        ? [
            'A recorded return payload is protocol evidence; it does not independently establish accepted consensus or successful execution.'
          ]
        : []),
      ...(!successful
        ? [
            'Submission, a decision, or protocol finality alone does not establish successful execution.'
          ]
        : [])
    ]
  }
}
