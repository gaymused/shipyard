import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
const transientRename = vi.hoisted(() => ({ failures: 0, attempts: 0 }))
vi.mock('node:fs', async (original) => {
  const actual = await original<typeof import('node:fs')>()
  return {
    ...actual,
    renameSync: (...args: Parameters<typeof actual.renameSync>) => {
      transientRename.attempts++
      if (transientRename.failures-- > 0)
        throw Object.assign(new Error('Destination temporarily held open'), { code: 'EPERM' })
      return actual.renameSync(...args)
    }
  }
})
import { openEvaluationBudget } from '../scripts/generation-evaluation-budget'
import { dollarsToUnits } from '@/lib/ai/generation'

describe('authorized one-time evaluation budget', () => {
  afterEach(() => {
    transientRename.failures = 0
    transientRename.attempts = 0
  })
  it('persists the reservation after a transient Windows destination lock', () => {
    const directory = mkdtempSync(join(tmpdir(), 'shipyard-budget-retry-'))
    const path = join(directory, 'ledger.json')
    const budget = openEvaluationBudget(path, '0.50')
    try {
      transientRename.failures = 2
      budget.reserve('transient-lock', dollarsToUnits('0.10'))
      budget.close()
      const resumed = openEvaluationBudget(path, '0.50')
      expect(resumed.snapshot().reservedUsd).toBe('0.1')
      resumed.close()
    } finally {
      budget.close()
      rmSync(directory, { recursive: true, force: true })
    }
  })
  it('persists reservations, excludes concurrent evaluators, and stops before the cap', () => {
    const directory = mkdtempSync(join(tmpdir(), 'shipyard-budget-'))
    const path = join(directory, 'ledger.json')
    try {
      const budget = openEvaluationBudget(path, '0.50')
      const free = budget.reserve('free-case', 0n)
      budget.finish(free, 0, 'completed')
      expect(budget.snapshot().reservedUsd).toBe('0')
      expect(() => budget.reserve('negative-case', -1n)).toThrow()
      expect(() => openEvaluationBudget(path, '0.50')).toThrow()
      for (let index = 0; index < 6; index++) {
        const id = budget.reserve(`case-${index}`, dollarsToUnits('0.0827392'))
        budget.finish(id, index === 0 ? 0.001 : null, index === 0 ? 'completed' : 'failed')
      }
      expect(budget.snapshot().reservedUsd).toBe('0.4964352')
      expect(() => budget.reserve('seventh', dollarsToUnits('0.0827392'))).toThrow(/budget/)
      budget.close()
      const resumed = openEvaluationBudget(path, '0.50')
      expect(resumed.snapshot().reportedCostUsd).toBe('0.001')
      expect(() => resumed.reserve('retry', dollarsToUnits('0.01'))).toThrow(/budget/)
      resumed.close()
      expect(() => openEvaluationBudget(path, '1')).toThrow(/authorization/)
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
