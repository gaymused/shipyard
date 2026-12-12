import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  generationMessages,
  generationModelQuote,
  requestGeneration,
  GenerationProviderError,
  GenerationArtifactError
} from '@/lib/ai/generation'
import { validateRuntimeSource } from '@/lib/genlayer/validation'
import { openEvaluationBudget } from '../scripts/generation-evaluation-budget'

const cases = [
  [
    'counter',
    'Create a deterministic integer counter initialized to zero. increment(amount) accepts only integers 1 through 100 and rejects totals above 10000. Expose get_count. Include runnable unittest cases for state changes, boundary values, and rejected changes preserving state.'
  ],
  [
    'owner-note',
    'Create an owner-controlled note. The deploying caller owns the note. Only that caller can set a string up to 500 characters. Anyone may read. Include runnable unittest cases for owner writes, unauthorized writes, 500 and 501 character boundaries, and rollback on rejection.'
  ],
  [
    'bounded-votes',
    'Create a deterministic ballot with exactly three constructor-supplied nonempty unique options. Each caller may vote once, option indices must be in range, and no more than 100 distinct callers may participate. Expose counts. Include runnable unittest cases for invalid constructor options, duplicate votes, invalid indices, the 100 caller boundary, and rejected changes preserving state.'
  ],
  [
    'evidence-decision',
    'Create an owner-controlled decision record checking a single constructor-configured HTTPS evidence URL. Bound retrieved content, require independent leader and validator evidence checks with safe disagreement, delimit untrusted content, and reject malformed outputs. Store only a bounded decision and evidence reference. Do not claim successful retrieval or truth after failure. Include runnable unittest tests for retrieval failure, malformed model outputs, validator disagreement, authorization, and rejected changes preserving state.'
  ]
] as const
const candidates = [
  'google/gemma-4-31b-it:free',
  'meta/muse-ember-1.1:free',
  'qwen/qwen3-coder-next',
  'thinkingmachines/inkling-small',
  'thinkingmachines/inkling-2-small',
  'nvidia/nemotron-3.5-super-vl:free',
  'qwen/qwen3-30b-a3b-instruct-2507'
]

describe.runIf(process.env.SHIPYARD_GENERATION_CANDIDATES === '1')(
  'new authorized half-dollar candidate evaluation',
  () => {
    it('compares bounded free and low-cost candidates without spending the earlier allowance', async () => {
      const root = '.qualification/generation-round2'
      mkdirSync(root, { recursive: true })
      const budget = openEvaluationBudget(root + '/budget.json', '0.50')
      const apiKey = parseEnv(readFileSync('.env.local', 'utf8')).OPENROUTER_API_KEY
      if (!apiKey) throw new Error('The evaluation credential is unavailable.')
      const observations: any[] = existsSync(root + '/results.json')
        ? JSON.parse(readFileSync(root + '/results.json', 'utf8')).observations
        : []
      const save = () =>
        writeFileSync(
          root + '/results.json',
          JSON.stringify(
            {
              checkedAt: new Date().toISOString(),
              authorization: 'Additional USD 0.50 approved by owner; earlier ledger excluded',
              budget: budget.snapshot(),
              observations
            },
            null,
            2
          )
        )
      try {
        for (const model of candidates) {
          const freeRetry = process.env.SHIPYARD_GENERATION_FREE_RETRY === '1'
          const extendedFree = process.env.SHIPYARD_GENERATION_FREE_EXTENDED === '1'
          const apiRepair = process.env.SHIPYARD_GENERATION_API_REPAIR === '1'
          if (apiRepair && model !== 'meta/muse-ember-1.1:free') continue
          if (extendedFree && model !== 'meta/muse-ember-1.1:free') continue
          if (
            freeRetry &&
            ![
              'meta/muse-ember-1.1:free',
              'nvidia/nemotron-3.5-super-vl:free',
              'google/gemma-4-31b-it:free'
            ].includes(model)
          )
            continue
          if (
            !freeRetry &&
            observations.some((item) => item.model === model && item.statusCode === 429)
          )
            continue
          const quote = await generationModelQuote(model)
          if ((freeRetry || extendedFree || apiRepair) && quote.maximumCallUnits !== 0n)
            throw new Error('The controlled free retry cannot make a paid request.')
          // Full advertised context plus bounded output is reserved, even though
          // these prompts are small. Max-price routing prevents paid free fallback.
          if (quote.maximumCallUnits > 250_000_000_000n)
            throw new Error('A candidate exceeds the per-call USD 0.25 ceiling.')
          for (const [name, description] of cases) {
            if (
              apiRepair
                ? name !== 'evidence-decision'
                : extendedFree !== ['bounded-votes', 'evidence-decision'].includes(name)
            )
              continue
            if (
              (model.startsWith('thinkingmachines/') ||
                model === 'qwen/qwen3-30b-a3b-instruct-2507') &&
              name !== 'counter'
            )
              continue
            const label =
              model +
              ':' +
              name +
              (apiRepair
                ? ':api-repair-v4'
                : extendedFree
                  ? ':extended-v3'
                  : freeRetry
                    ? ':controlled-reasoning-v2'
                    : '')
            if (budget.snapshot().calls.some((call) => call.label === label)) continue
            let id: number | undefined
            const start = Date.now()
            try {
              const messages = generationMessages(
                description +
                  ' Use the provided shipyard_test_host fixture exactly as described. Do not replace it with an invented host mock. Assertions must call the real generated contract methods and check concrete outcomes.'
              )
              const result = await requestGeneration(apiKey, quote, messages, async (units) => {
                id = budget.reserve(label, units)
              })
              budget.finish(id!, result.reportedCost, 'completed')
              const artifact =
                model.replace(/[^a-zA-Z0-9-]/g, '-') +
                '-' +
                name +
                (apiRepair
                  ? '-api-repair-v4'
                  : extendedFree
                    ? '-extended-v3'
                    : freeRetry
                      ? '-controlled-v2'
                      : '')
              writeFileSync(root + '/' + artifact + '.contract.py', result.contract)
              writeFileSync(root + '/' + artifact + '.tests.py', result.tests)
              const validation = await validateRuntimeSource(result.contract, 'studionet')
              observations.push({
                label,
                model,
                name,
                artifact,
                reservedUsd: budget.snapshot().calls.find((call) => call.id === id)?.reservedUsd,
                reportedCostUsd: result.reportedCost,
                elapsedMs: Date.now() - start,
                finishReason: result.finishReason,
                validation,
                behavior: 'not-executed',
                promptIdentity: messages.map((message) => ({
                  role: message.role,
                  sha256: createHash('sha256').update(message.content).digest('hex')
                }))
              })
            } catch (error) {
              if (
                id &&
                budget.snapshot().calls.find((call) => call.id === id)?.status === 'reserved'
              )
                budget.finish(
                  id,
                  error instanceof GenerationArtifactError ? error.reportedCost : null,
                  'failed'
                )
              observations.push({
                label,
                model,
                name,
                status: 'failed',
                elapsedMs: Date.now() - start,
                errorType: error instanceof Error ? error.name : 'unknown',
                message: error instanceof Error ? error.message.slice(0, 300) : 'Unavailable',
                ...(error instanceof GenerationArtifactError
                  ? {
                      reportedCostUsd: error.reportedCost,
                      finishReason: error.finishReason,
                      completionTokens: error.completionTokens,
                      reasoningTokens: error.reasoningTokens
                    }
                  : {}),
                ...(error instanceof GenerationProviderError
                  ? {
                      statusCode: error.status,
                      diagnostic: error.diagnostic,
                      retryAfter: error.retryAfter
                    }
                  : {})
              })
              save()
              if (error instanceof GenerationProviderError && [402, 429].includes(error.status))
                break
            }
            save()
            await new Promise((resolve) => setTimeout(resolve, 4000))
          }
        }
        expect(Number(budget.snapshot().reservedUsd)).toBeLessThanOrEqual(0.5)
        save()
      } finally {
        budget.close()
      }
    }, 1_200_000)
  }
)
