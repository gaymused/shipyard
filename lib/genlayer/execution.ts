import { isSuccessful } from 'genlayer-js'
import type { GenLayerTransaction, TransactionDecisionOutcome } from 'genlayer-js/types'

/** VM return success and protocol finalization do not establish consensus acceptance. */
export function consensusOutcome(
  transaction: GenLayerTransaction
): TransactionDecisionOutcome | null {
  const lifecycle = transaction.lifecycle
  const outcome =
    lifecycle && (lifecycle.state === 'decided' || lifecycle.state === 'finalized')
      ? lifecycle.outcome
      : undefined
  return outcome &&
    ['accepted', 'undetermined', 'validators-timeout', 'leader-timeout'].includes(outcome)
    ? outcome
    : null
}

export function hasAcceptedExecution(transaction: GenLayerTransaction): boolean {
  return consensusOutcome(transaction) === 'accepted' && isSuccessful(transaction)
}
