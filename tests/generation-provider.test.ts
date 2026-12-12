import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  generationModelQuote,
  requestGeneration,
  GenerationArtifactError
} from '@/lib/ai/generation'

afterEach(() => vi.unstubAllGlobals())

describe('generation provider compatibility', () => {
  it('quotes free models and handles empty mandatory reasoning effort lists', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          data: [
            {
              id: 'free-test',
              context_length: 32768,
              pricing: { prompt: '0', completion: '0' },
              supported_parameters: ['reasoning'],
              reasoning: { mandatory: true, supported_efforts: [] }
            }
          ]
        })
      )
    )
    const quote = await generationModelQuote('free-test')
    expect(quote.maximumCallUnits).toBe(0n)
    expect(quote.jsonResponseSupported).toBe(false)
    expect(quote.reasoning).toEqual({ effort: 'low' })
  })

  it('omits unsupported JSON parameters and prevents paid fallback for a free request', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        Response.json({
          choices: [
            {
              finish_reason: 'stop',
              message: {
                content: JSON.stringify({
                  contract: 'class Example: pass',
                  tests: 'def test_x():\n assert True'
                })
              }
            }
          ],
          usage: { cost: 0 }
        })
      )
    vi.stubGlobal('fetch', fetch)
    const reserve = vi.fn().mockResolvedValue(undefined)
    await requestGeneration(
      'test-key',
      {
        id: 'free-test',
        contextLength: 32768,
        promptPrice: '0',
        completionPrice: '0',
        maximumCallUnits: 0n,
        jsonResponseSupported: false,
        reasoning: { enabled: false }
      },
      [{ role: 'user', content: 'Generate a counter.' }],
      reserve
    )
    const body = JSON.parse(fetch.mock.calls[0][1].body)
    expect(body).not.toHaveProperty('response_format')
    expect(body.reasoning).toEqual({ enabled: false })
    expect(body.provider.max_price).toEqual({ prompt: 0, completion: 0, request: 0 })
    expect(reserve).toHaveBeenCalledWith(0n)
  })

  it('retains billed usage when reasoning consumes the output allowance without code', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          choices: [{ finish_reason: 'length', message: { content: '' } }],
          usage: {
            cost: 0.002,
            completion_tokens: 4096,
            completion_tokens_details: { reasoning_tokens: 4096 }
          }
        })
      )
    )
    const error = await requestGeneration(
      'test-key',
      {
        id: 'reasoning-test',
        contextLength: 32768,
        promptPrice: '0',
        completionPrice: '0',
        maximumCallUnits: 0n
      },
      [{ role: 'user', content: 'Generate a counter.' }],
      async () => {}
    ).catch((error) => error)
    expect(error).toBeInstanceOf(GenerationArtifactError)
    expect(error.message).toMatch(/exhausted/)
    expect(error.reportedCost).toBe(0.002)
    expect(error.reasoningTokens).toBe(4096)
  })
})
