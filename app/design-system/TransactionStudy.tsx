'use client'

import { useState } from 'react'
import TransactionReview from '@/components/transactions/TransactionReview'
import { Button, Notice } from '@/components/ui/Foundation'
import type { FeeQuote } from '@/lib/genlayer/transactions'

const quote: FeeQuote = {
  networkId: 'studionet',
  kind: 'write',
  method: 'Illustrative action',
  deposit: '1000000000000000',
  value: '0',
  source: 'network',
  posture: 'low',
  distribution: {},
  quotedAt: 0,
  expiresAt: 0,
  policy: 'design-fixture',
  gasless: false,
}

/** Exercises the shipped review component without a signing provider or submission. */
export default function TransactionStudy() {
  const [review, setReview] = useState(false)
  const [outcome, setOutcome] = useState<string | null>(null)
  return (
    <section>
      <h2>Wallet handoff and administration</h2>
      <div className="sy-reference-grid">
        <div className="sy-surface">
          <h3>Review before wallet handoff</h3>
          <p>
            The real transaction review component is available here with an illustrative 0.001 GEN
            amount. This is not a live quote and cannot submit a transaction.
          </p>
          <Button
            onClick={() => {
              setOutcome(null)
              setReview(true)
            }}
          >
            Review transaction study
          </Button>
          {outcome && (
            <Notice title="Design study completed">{outcome} No wallet request was made.</Notice>
          )}
        </div>
        <div className="sy-surface">
          <h3>Privileged operations</h3>
          <p>
            Administration uses the same typography, tables, feedback, and appearance controls.
            Access checks precede privileged data; failed authentication and unavailable services
            need explicit states.
          </p>
          <Notice title="No administrative access">
            This study grants no privileges and retrieves no private metrics. Full administration
            migration remains Phase 7.
          </Notice>
        </div>
      </div>
      {review && (
        <TransactionReview
          quote={quote}
          onDecision={(decision) => {
            setReview(false)
            setOutcome(
              decision.action === 'approve'
                ? 'The review was confirmed.'
                : decision.action === 'revise'
                  ? 'An updated live quote would be required.'
                  : 'The review was cancelled.'
            )
          }}
        />
      )}
    </section>
  )
}
