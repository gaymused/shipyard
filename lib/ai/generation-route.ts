import 'server-only'
import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth/session'
import { getModel } from '@/lib/ai/models'
import { generationMessages, generationModelQuote, requestGeneration } from './generation'
import { reserveDailyGenerationBudget } from './budget'
import { readJsonBody, safeRequestError } from '@/lib/server/http'
import { rateLimit } from '@/lib/ratelimit'
import { getRedis } from '@/lib/redis'
import { DEFAULT_NETWORK, isNetworkId, NETWORKS } from '@/lib/genlayer/networks'
import { validateRuntimeSource } from '@/lib/genlayer/validation'

export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session?.address)
    return NextResponse.json(
      { error: 'Sign in before generating a contract draft.' },
      { status: 401 }
    )
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey || !getRedis())
    return NextResponse.json(
      { error: 'The generation service is currently unavailable.' },
      { status: 503 }
    )
  let body: Record<string, unknown>
  try {
    body = await readJsonBody(req, 24_576)
  } catch (cause) {
    const failure = safeRequestError(cause)
    return NextResponse.json({ error: failure.error }, { status: failure.status })
  }
  const { description, modelId } = body
  const model = typeof modelId === 'string' ? getModel(modelId) : undefined
  const network = body.network ?? DEFAULT_NETWORK
  if (
    typeof description !== 'string' ||
    !description.trim() ||
    description.length > 4000 ||
    typeof modelId !== 'string' ||
    !model
  )
    return NextResponse.json(
      { error: 'Provide a bounded description and a supported model.' },
      { status: 400 }
    )
  if (model.tier === 'paid' && !process.env.GENERATION_DAILY_BUDGET_USD)
    return NextResponse.json(
      {
        error: 'Paid generation is unavailable. Choose the free preview or provide your own source.'
      },
      { status: 503 }
    )
  if (!isNetworkId(network) || network === 'localnet' || !NETWORKS[network].writeEnabled)
    return NextResponse.json(
      { error: 'Choose a supported hosted runtime for the draft schema check.' },
      { status: 400 }
    )
  const quota = await rateLimit(`generation:wallet:${session.address}`, 3, 86400, {
    requireDurable: true
  })
  if (!quota.allowed)
    return NextResponse.json(
      {
        error: quota.unavailable
          ? 'Generation quotas are temporarily unavailable.'
          : 'Your generation request limit has been reached. Retry after the current window.'
      },
      {
        status: quota.unavailable ? 503 : 429,
        headers: { 'Retry-After': String(quota.retryAfter) }
      }
    )
  try {
    const quote = await generationModelQuote(modelId)
    if (model.tier === 'free' && quote.maximumCallUnits !== 0n)
      throw new Error('The free preview is unavailable at a verified zero price.')
    const messages = generationMessages(description.trim())
    let generated = await requestGeneration(apiKey, quote, messages, reserveDailyGenerationBudget)
    let validation = await validateRuntimeSource(generated.contract, network)
    let repaired = false
    if (validation.status === 'rejected') {
      generated = await requestGeneration(
        apiKey,
        quote,
        [
          ...messages,
          { role: 'assistant', content: generated.raw },
          {
            role: 'user',
            content: `The runtime rejected this draft:\n${validation.errors.join('\n').slice(0, 4000)}\nReturn the same JSON artifact format with a corrected contract and meaningful tests. Do not claim the tests have run.`
          }
        ],
        reserveDailyGenerationBudget
      )
      validation = await validateRuntimeSource(generated.contract, network)
      repaired = true
    }
    return NextResponse.json(
      {
        contract: generated.contract,
        tests: generated.tests,
        testsStatus: 'not-run',
        validation,
        model: quote.id,
        remaining: quota.remaining,
        repaired,
        reportedCost: generated.reportedCost
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch {
    return NextResponse.json(
      {
        error:
          'A bounded contract draft could not be generated. No validated deployment is being claimed. Retry later or provide your own source.'
      },
      { status: 503 }
    )
  }
}
