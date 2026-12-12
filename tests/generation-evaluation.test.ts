import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { describe, expect, it } from 'vitest'
import {
  GenerationProviderError,
  generationMessages,
  generationModelQuote,
  requestGeneration,
} from '@/lib/ai/generation'
import { validateRuntimeSource } from '@/lib/genlayer/validation'
import { openEvaluationBudget } from '../scripts/generation-evaluation-budget'

const cases = [
  [
    'bounded-counter',
    'Create an integer counter with constructor default zero, public read, and increment by 1 through 100. Reject invalid increments and a total above 10000 without changing state. Include boundary and rejected-write tests.',
  ],
  [
    'owner-notebook',
    'Create an owner-controlled notebook. The owner is the deploying caller, never a placeholder. Only the owner can replace a note up to 500 characters. Anyone can read. Test access control and length bounds.',
  ],
  [
    'bounded-votes',
    'Create a deterministic ballot with exactly three constructor-supplied nonempty unique options. Each caller may vote once, option indices must be in range, and no more than 100 distinct callers may participate. Expose counts. Test duplicate votes and invalid options.',
  ],
  [
    'evidence-decision',
    'Create an owner-controlled decision record checking a single constructor-configured HTTPS evidence URL. Bound retrieved content, use independent leader and validator evidence checks with safe disagreement, delimit untrusted content, and reject malformed outputs. Store only a bounded decision and evidence reference. Do not claim successful retrieval or truth after a failure. Include mocked retrieval, malformed-output, disagreement, and authorization tests.',
  ],
] as const

describe.runIf(process.env.SHIPYARD_GENERATION_EVAL === '1')(
  'paid generation evaluation within the authorized USD 0.50 cap',
  () => {
    it('records artifacts and runtime observations without claiming behavior certification', async () => {
      const apiKey = parseEnv(readFileSync('.env.local', 'utf8')).OPENROUTER_API_KEY
      if (!apiKey) throw new Error('The configured generation credential is unavailable.')
      mkdirSync('.qualification/generation-evaluation', { recursive: true })
      const budget = openEvaluationBudget(
        '.qualification/generation-evaluation-budget.json',
        '0.50'
      )
      const resultsPath = '.qualification/generation-evaluation/results.json'
      const observations: unknown[] = existsSync(resultsPath)
        ? JSON.parse(readFileSync(resultsPath, 'utf8')).observations
        : []
      try {
        const quote = await generationModelQuote('qwen/qwen3-coder')
        const retry = process.env.SHIPYARD_GENERATION_EVAL_RETRY
        if (retry && !cases.some(([label]) => label === retry))
          throw new Error('Unknown evaluation retry case.')
        for (const [caseLabel, description] of cases) {
          if (retry && caseLabel !== retry) continue
          const label = retry ? `${caseLabel}:retry-1` : caseLabel
          // A restarted evaluation never silently repeats an already reserved case.
          if (budget.snapshot().calls.some((call) => call.label === label)) continue
          let id: number | undefined
          try {
            const result = await requestGeneration(
              apiKey,
              quote,
              generationMessages(description),
              async (units) => {
                id = budget.reserve(label, units)
              }
            )
            budget.finish(id!, result.reportedCost, 'completed')
            const artifactName = label.replace(':', '-')
            writeFileSync(
              `.qualification/generation-evaluation/${artifactName}.contract.py`,
              result.contract
            )
            writeFileSync(
              `.qualification/generation-evaluation/${artifactName}.tests.py`,
              result.tests
            )
            const validation = await validateRuntimeSource(result.contract, 'studionet')
            observations.push({
              label,
              reportedCostUsd: result.reportedCost,
              finishReason: result.finishReason,
              validation,
              behaviorTests: 'not-run',
            })
          } catch (error) {
            const call = budget.snapshot().calls.find((call) => call.id === id)
            if (call?.status === 'reserved') budget.finish(id!, null, 'failed')
            observations.push({
              label,
              status: 'evaluation-failed',
              error: error instanceof Error ? error.message.slice(0, 1000) : 'Evaluation failed.',
              ...(error instanceof GenerationProviderError
                ? { providerDiagnostic: error.diagnostic, retryAfter: error.retryAfter }
                : {}),
            })
            if (error instanceof GenerationProviderError && error.status === 429) {
              writeFileSync(
                resultsPath,
                JSON.stringify(
                  {
                    evaluatedAt: new Date().toISOString(),
                    observations,
                    budget: budget.snapshot(),
                  },
                  null,
                  2
                )
              )
              break
            }
          }
          writeFileSync(
            '.qualification/generation-evaluation/results.json',
            JSON.stringify(
              { evaluatedAt: new Date().toISOString(), observations, budget: budget.snapshot() },
              null,
              2
            )
          )
          if (
            budget
              .snapshot()
              .calls.some(
                (call) =>
                  call.reportedCostUsd !== null &&
                  Number(call.reportedCostUsd) > Number(call.reservedUsd)
              )
          )
            throw new Error(
              'Provider pricing exceeded its bound; no further requests are permitted.'
            )
        }
        expect(Number(budget.snapshot().reservedUsd)).toBeLessThanOrEqual(0.5)
      } finally {
        budget.close()
      }
    }, 600_000)
  }
)
