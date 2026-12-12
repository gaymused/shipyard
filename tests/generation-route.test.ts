import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
const state = vi.hoisted(() => ({
  signedIn: true,
  allowed: true,
  units: 0n,
  quoteCalls: 0,
  requestCalls: 0,
  durable: false,
  budgetCalls: [] as unknown[],
  reservations: [] as bigint[],
  validations: [] as string[]
}))
vi.mock('@/lib/auth/session', () => ({
  getSession: async () => (state.signedIn ? { address: '0x' + '1'.repeat(40) } : null)
}))
vi.mock('@/lib/redis', () => ({
  getRedis: () => ({
    eval: async (...args: unknown[]) => {
      state.budgetCalls.push(args)
      return 1
    }
  })
}))
vi.mock('@/lib/ratelimit', () => ({
  rateLimit: async (
    _key: string,
    _limit: number,
    _seconds: number,
    options: { requireDurable: boolean }
  ) => {
    state.durable = options.requireDurable
    return { allowed: state.allowed, unavailable: !state.allowed, remaining: 2, retryAfter: 30 }
  }
}))
vi.mock('@/lib/ai/generation', async (original) => ({
  ...(await original<typeof import('@/lib/ai/generation')>()),
  generationModelQuote: async (id: string) => {
    state.quoteCalls++
    return { id, maximumCallUnits: state.units }
  },
  requestGeneration: async (
    _key: string,
    quote: { maximumCallUnits: bigint },
    _messages: unknown,
    reserve: (units: bigint) => Promise<void>
  ) => {
    state.reservations.push(quote.maximumCallUnits)
    await reserve(quote.maximumCallUnits)
    state.requestCalls++
    return { contract: 'draft source', tests: 'draft tests', raw: '{}', reportedCost: 0 }
  }
}))
vi.mock('@/lib/genlayer/validation', () => ({
  validateRuntimeSource: async () => ({
    status: state.validations.shift() ?? 'schema-checked',
    errors: ['A runtime diagnostic'],
    network: 'studionet'
  })
}))
import { POST } from '@/lib/ai/generation-route'
const request = (modelId = 'meta/muse-ember-1.1:free') =>
  new NextRequest('http://localhost/api/generate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      description: 'Create a bounded counter.',
      modelId,
      network: 'studionet'
    })
  })
beforeEach(() => {
  Object.assign(state, {
    signedIn: true,
    allowed: true,
    units: 0n,
    quoteCalls: 0,
    requestCalls: 0,
    durable: false,
    budgetCalls: [],
    reservations: [],
    validations: []
  })
  vi.stubEnv('OPENROUTER_API_KEY', 'test-provider-key')
  vi.stubEnv('GENERATION_DAILY_BUDGET_USD', '')
})
afterEach(() => vi.unstubAllEnvs())
describe('free-preview generation and paid budget boundaries', () => {
  it('allows the evaluated free model without authorizing recurring paid spending', async () => {
    const response = await POST(request())
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      model: 'meta/muse-ember-1.1:free',
      testsStatus: 'not-run'
    })
    expect(state.durable).toBe(true)
    expect(state.reservations).toEqual([0n])
    expect(state.budgetCalls).toEqual([])
  })
  it('refuses a nonzero catalog quote for a model labelled free before calling inference', async () => {
    state.units = 1n
    expect((await POST(request())).status).toBe(503)
    expect(state.quoteCalls).toBe(1)
    expect(state.requestCalls).toBe(0)
    expect(state.reservations).toEqual([])
  })
  it('keeps paid generation disabled without an explicit recurring budget', async () => {
    expect((await POST(request('qwen/qwen3-coder'))).status).toBe(503)
    expect(state.quoteCalls).toBe(0)
    expect(state.requestCalls).toBe(0)
  })
  it('enforces authentication, allowlisting and durable quotas for free requests too', async () => {
    state.signedIn = false
    expect((await POST(request())).status).toBe(401)
    state.signedIn = true
    expect((await POST(request('unreviewed-model:free'))).status).toBe(400)
    state.allowed = false
    expect((await POST(request())).status).toBe(503)
    expect(state.requestCalls).toBe(0)
  })
  it('limits runtime repair to one further zero-price request and retains its status', async () => {
    state.validations = ['rejected', 'rejected']
    const response = await POST(request())
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      repaired: true,
      testsStatus: 'not-run',
      validation: { status: 'rejected' }
    })
    expect(state.requestCalls).toBe(2)
    expect(state.reservations).toEqual([0n, 0n])
  })
})
