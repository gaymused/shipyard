import { describe, expect, it } from 'vitest'
import { decisionReceipt } from '@/lib/records/decision-receipt'

describe('decision receipt evidence boundary', () => {
  it('does not infer execution success, fee settlement, inputs, or validator reasoning', () => {
    const receipt = decisionReceipt(
      {
        tx_id: 'observed',
        environment_id: 'original-environment',
        phase: 'decided',
        successful: true,
        evidence: { privateReasoning: 'do not publish', fees: { refund: 'invented' } }
      },
      { network: 'studionet', chain_id: 61999 }
    )
    expect(receipt.observation.successful).toBe(false)
    expect(receipt.identity.environmentId).toBe('original-environment')
    expect(receipt.inputs).toBeNull()
    expect(receipt.fees.refunded).toBeNull()
    expect(receipt.recovery.actions).toEqual([])
    expect(JSON.stringify(receipt)).not.toContain('do not publish')
    expect(JSON.stringify(receipt)).not.toContain('invented')
  })
  it('preserves successful finalization and exact source references independently', () => {
    const receipt = decisionReceipt(
      { phase: 'finalized', successful: true, evidence: { consensus_outcome: 'accepted' } },
      { network: 'studionet' },
      {
        source_hash: 'exact-source',
        source_matched: false,
        source_provenance: 'deployment-transaction',
        deploy_tx: 'deployment'
      }
    )
    expect(receipt.observation).toMatchObject({ successful: true, consensusOutcome: 'accepted' })
    expect(receipt.source).toMatchObject({ sha256: 'exact-source', matched: false })
    expect(receipt.warnings).toEqual([])
  })
})
