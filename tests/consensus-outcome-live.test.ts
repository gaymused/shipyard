import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { checkedHash, createReadClient } from '@/lib/genlayer/client'
import { inspectWrite } from '@/lib/records/write-evidence'
import { consensusOutcome, hasAcceptedExecution } from '@/lib/genlayer/execution'

// Retained failed qualification fixture. Its VM returned, but consensus did not
// accept the proposed state. Public receipt/state reads only; no wallet or key.
describe.runIf(process.env.SHIPYARD_CONSENSUS_OUTCOME === '1')(
  'actual finalized undetermined receipt',
  () => {
    it('rejects the successful-return shortcut in the client and server evidence adapter', async () => {
      const hash = '0xcaad886af850010ecd56eefd4e8e9aa0312cfc1de82a0986ab093347dca70604' as const
      const address = '0xb7c2e0269134F15fC50697C24729ee22F9bCE214' as const
      const reader = await createReadClient('studionet')
      const tx = await reader.getTransaction({ hash: checkedHash(hash) })
      expect(tx.statusName).toBe('FINALIZED')
      expect(tx.txExecutionResultName).toBe('FINISHED_WITH_RETURN')
      expect(consensusOutcome(tx)).toBe('undetermined')
      expect(hasAcceptedExecution(tx)).toBe(false)
      const evidence = await inspectWrite('studionet', hash)
      expect(evidence.status).toBe('observed')
      if (evidence.status !== 'observed')
        throw new Error('The actual write evidence was unavailable.')
      expect(evidence.evidence).toMatchObject({
        phase: 'failed',
        successful: false,
        execution_result: 'FINISHED_WITH_RETURN'
      })
      const answer = await reader.readContract({
        address,
        functionName: 'get_last_answer',
        args: []
      })
      expect(answer).toBe('')
      writeFileSync(
        '.qualification/consensus-outcome-live.json',
        JSON.stringify(
          {
            checkedAt: new Date().toISOString(),
            network: 'studionet',
            hash,
            address,
            status: tx.statusName,
            execution: tx.txExecutionResultName,
            consensus: consensusOutcome(tx),
            accepted: false,
            serverPhase: evidence.evidence.phase,
            observedAnswer: answer,
            scope:
              'Actual retained receipt and current fixture state; no chain submission or database mutation'
          },
          null,
          2
        )
      )
    }, 120000)
  }
)
