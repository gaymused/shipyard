import 'server-only'
import { boundedFetch } from '@/lib/server/fetch'
import { record } from '@/lib/genlayer/rpc'
import { GENLAYER_STRUCTURED_SYSTEM_PROMPT } from './systemPrompt'

export const MONEY_SCALE = 1_000_000_000_000n
export const GENERATION_OUTPUT_TOKENS = 4096
export function dollarsToUnits(value: string): bigint {
  if (!/^\d+(?:\.\d{1,12})?$/.test(value))
    throw new Error('The monetary amount is outside supported precision.')
  const [whole, fraction = ''] = value.split('.')
  const units = BigInt(whole) * MONEY_SCALE + BigInt(fraction.padEnd(12, '0'))
  if (units > BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error('The monetary amount is outside supported precision.')
  return units
}
export function unitsToDollars(value: bigint): string {
  return `${value / MONEY_SCALE}.${(value % MONEY_SCALE).toString().padStart(12, '0')}`.replace(
    /\.?0+$/,
    ''
  )
}
export type ModelQuote = {
  id: string
  contextLength: number
  promptPrice: string
  completionPrice: string
  maximumCallUnits: bigint
  jsonResponseSupported?: boolean
  reasoning?: { enabled?: boolean; effort?: string; max_tokens?: number }
}
export async function generationModelQuote(modelId: string): Promise<ModelQuote> {
  const response = await boundedFetch(8_388_608, 15_000)('https://openrouter.ai/api/v1/models')
  if (!response.ok) throw new Error('The generation model catalog is unavailable.')
  const payload = record(await response.json())
  const model = (Array.isArray(payload.data) ? payload.data : [])
    .map(record)
    .find((item) => item.id === modelId)
  if (
    !model ||
    !Number.isSafeInteger(model.context_length) ||
    Number(model.context_length) < GENERATION_OUTPUT_TOKENS ||
    Number(model.context_length) > 2_000_000
  )
    throw new Error('The configured model is unavailable or has unsupported limits.')
  const pricing = record(model.pricing)
  if (typeof pricing.prompt !== 'string' || typeof pricing.completion !== 'string')
    throw new Error('The configured model has no supported price quote.')
  const prompt = dollarsToUnits(pricing.prompt),
    completion = dollarsToUnits(pricing.completion)
  // Reserve the entire advertised context plus maximum output. Actual prompts
  // are much smaller; this deliberately bounds requests without guessing tokens.
  const maximumCallUnits =
    BigInt(Number(model.context_length)) * prompt + BigInt(GENERATION_OUTPUT_TOKENS) * completion
  if (maximumCallUnits < 0n || maximumCallUnits > BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error('The configured model price cannot be bounded.')
  const efforts = record(model.reasoning).supported_efforts
  const lowestEffort = Array.isArray(efforts)
    ? efforts.filter((effort): effort is string => typeof effort === 'string' && !!effort).at(-1)
    : undefined
  return {
    id: modelId,
    contextLength: Number(model.context_length),
    promptPrice: pricing.prompt,
    completionPrice: pricing.completion,
    maximumCallUnits,
    jsonResponseSupported:
      Array.isArray(model.supported_parameters) &&
      model.supported_parameters.includes('response_format'),
    ...(Array.isArray(model.supported_parameters) &&
    model.supported_parameters.includes('reasoning')
      ? {
          reasoning:
            record(model.reasoning).mandatory === true
              ? {
                  effort: lowestEffort ?? 'low'
                }
              : { enabled: false }
        }
      : {})
  }
}
export type GenerationMessage = { role: 'system' | 'user' | 'assistant'; content: string }
export class GenerationProviderError extends Error {
  constructor(
    readonly status: number,
    readonly retryAfter: string | null,
    readonly diagnostic: string
  ) {
    super(`The generation provider returned HTTP ${status}.`)
  }
}
export class GenerationArtifactError extends Error {
  constructor(
    message: string,
    readonly reportedCost: number | null,
    readonly finishReason: unknown,
    readonly completionTokens: number | null,
    readonly reasoningTokens: number | null
  ) {
    super(message)
    this.name = 'GenerationArtifactError'
  }
}
export function generationMessages(description: string): GenerationMessage[] {
  return [
    { role: 'system', content: GENLAYER_STRUCTURED_SYSTEM_PROMPT },
    { role: 'user', content: description }
  ]
}
export function parseGeneration(content: string): { contract: string; tests: string } {
  if (new TextEncoder().encode(content).byteLength > 131_072)
    throw new Error('The generated result exceeds the supported size.')
  const parsed = record(JSON.parse(content))
  if (
    typeof parsed.contract !== 'string' ||
    !parsed.contract.trim() ||
    typeof parsed.tests !== 'string' ||
    !parsed.tests.trim()
  )
    throw new Error('Generation must include contract source and meaningful tests.')
  if (
    new TextEncoder().encode(parsed.contract).byteLength > 65_536 ||
    new TextEncoder().encode(parsed.tests).byteLength > 65_536
  )
    throw new Error('The generated source or tests exceed the supported size.')
  if (
    !/def\s+test_\w+\s*\(/.test(parsed.tests) ||
    !/\bassert\b|self\.assert\w+\s*\(/.test(parsed.tests)
  )
    throw new Error('The generated test artifact has no recognizable assertions.')
  return { contract: parsed.contract, tests: parsed.tests }
}
export async function requestGeneration(
  apiKey: string,
  quote: ModelQuote,
  messages: GenerationMessage[],
  reserve: (units: bigint) => Promise<void>
) {
  if (
    messages.reduce(
      (size, message) => size + new TextEncoder().encode(message.content).byteLength,
      0
    ) > 98_304
  )
    throw new Error('The generation context is too large.')
  await reserve(quote.maximumCallUnits)
  const response = await boundedFetch(262_144, 120_000)(
    'https://openrouter.ai/api/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://genshipyard.com',
        'X-Title': 'Shipyard'
      },
      body: JSON.stringify({
        model: quote.id,
        messages,
        max_tokens: GENERATION_OUTPUT_TOKENS,
        temperature: 0.2,
        ...(quote.jsonResponseSupported !== false
          ? { response_format: { type: 'json_object' } }
          : {}),
        ...(quote.reasoning ? { reasoning: quote.reasoning } : {}),
        provider: {
          require_parameters: true,
          max_price: {
            prompt: Number(quote.promptPrice) * 1_000_000,
            completion: Number(quote.completionPrice) * 1_000_000,
            request: 0
          }
        },
        usage: { include: true }
      })
    }
  )
  if (!response.ok) {
    let diagnostic = ''
    try {
      const error = record(record(await response.json()).error)
      if (typeof error.message === 'string')
        diagnostic = error.message.replaceAll(apiKey, '[redacted]').slice(0, 500)
    } catch {
      /* The HTTP status remains available without a readable error body. */
    }
    throw new GenerationProviderError(
      response.status,
      response.headers.get('retry-after'),
      diagnostic
    )
  }
  const payload = record(await response.json()),
    choice = record(Array.isArray(payload.choices) ? payload.choices[0] : null)
  const content = record(choice.message).content
  const usage = record(payload.usage)
  const reportedCost =
    typeof usage.cost === 'number' && Number.isFinite(usage.cost) && usage.cost >= 0
      ? usage.cost
      : null
  const artifactError = (message: string) =>
    new GenerationArtifactError(
      message,
      reportedCost,
      choice.finish_reason,
      typeof usage.completion_tokens === 'number' ? usage.completion_tokens : null,
      typeof record(usage.completion_tokens_details).reasoning_tokens === 'number'
        ? Number(record(usage.completion_tokens_details).reasoning_tokens)
        : null
    )
  if (typeof content !== 'string' || !content.trim())
    throw artifactError(
      choice.finish_reason === 'length'
        ? 'The model exhausted its output allowance without a usable source artifact.'
        : 'The generation provider returned no source artifact.'
    )
  let parsed
  try {
    parsed = parseGeneration(content)
  } catch {
    throw artifactError('The model returned an invalid or incomplete contract-and-tests artifact.')
  }
  return {
    ...parsed,
    raw: content,
    reportedCost: reportedCost,
    finishReason: choice.finish_reason
  }
}
