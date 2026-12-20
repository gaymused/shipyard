import { expect, it, vi } from 'vitest'
import { faucetTurnstileVerifier } from '@/lib/faucets/turnstile'

const expected = { action: 'faucet-claim', hostname: 'genshipyard.com' } as const
function fixture() {
  let clock = Date.parse('2026-12-20T12:00:00Z')
  const consumed = new Set<string>()
  const store = { set: vi.fn(async (key: string) => {
    if (consumed.has(key)) return null
    consumed.add(key); return 'OK'
  }) }
  const valid = { success: true, hostname: expected.hostname, action: expected.action, challenge_ts: new Date(clock).toISOString() }
  const fetcher = vi.fn(async () => Response.json(valid))
  const dependencies = { store: () => store, secret: () => 'synthetic-test-secret', hostname: () => expected.hostname, fetch: fetcher, now: () => clock }
  return { dependencies, valid, fetcher, store, advance: (amount: number) => { clock += amount }, verify: faucetTurnstileVerifier(dependencies) }
}

it('validates the exact action and hostname, reserves digest only, and rejects concurrent redemption', async () => {
  const f = fixture()
  const results = await Promise.all(Array.from({ length: 16 }, () => f.verify('synthetic-token', expected)))
  expect(results.filter(Boolean)).toHaveLength(1)
  expect(f.fetcher).toHaveBeenCalledTimes(1)
  expect(f.store.set).toHaveBeenCalledWith(expect.stringMatching(/^shipyard:faucet:turnstile:v1:0x[0-9a-f]{64}$/), 'consumed', { nx: true, ex: 360 })
  expect(f.fetcher).toHaveBeenCalledWith('https://challenges.cloudflare.com/turnstile/v0/siteverify', expect.objectContaining({ redirect: 'error', cache: 'no-store', method: 'POST' }))
})

it('rejects missing configuration and unverifiable durable storage before provider access', async () => {
  for (const patch of [{ secret: () => undefined }, { hostname: () => undefined }, { store: () => null },
    { store: () => ({ set: async () => 'ambiguous' }) }, { store: () => ({ set: async () => { throw Error() } }) }]) {
    const f = fixture()
    expect(await faucetTurnstileVerifier({ ...f.dependencies, ...patch })('synthetic-token', expected)).toBe(false)
    expect(f.fetcher).not.toHaveBeenCalled()
  }
})

it('rejects malformed tokens, wrong actions and hostnames before storage', async () => {
  const f = fixture()
  for (const token of ['', 'x'.repeat(2049), 'token\n', 'token value']) expect(await f.verify(token, expected)).toBe(false)
  expect(await f.verify('token', { ...expected, hostname: 'localhost' })).toBe(false)
  expect(await f.verify('token', { ...expected, action: 'login' as never })).toBe(false)
  expect(f.store.set).not.toHaveBeenCalled()
})

it('rejects upstream failures, mismatches, expiration and invalid response envelopes', async () => {
  for (const patch of [{ success: false }, { action: 'other' }, { hostname: 'attacker.example' },
    { challenge_ts: 'invalid' }, { challenge_ts: '2026-12-20T11:55:00Z' }, { challenge_ts: '2026-12-20T12:00:31Z' },
    { 'error-codes': ['timeout-or-duplicate'] }]) {
    const f = fixture(); f.fetcher.mockResolvedValueOnce(Response.json({ ...f.valid, ...patch }))
    expect(await f.verify('synthetic-token', expected)).toBe(false)
    expect(await f.verify('synthetic-token', expected)).toBe(false)
    expect(f.fetcher).toHaveBeenCalledTimes(1)
  }
  for (const response of [new Response('invalid json'), Response.json({ success: true }, { status: 500 }), new Response('x'.repeat(16385))]) {
    const f = fixture(); f.fetcher.mockResolvedValueOnce(response)
    expect(await f.verify('synthetic-token', expected)).toBe(false)
  }
})

it('keeps an ambiguous verification consumed and rejects clock drift and verification delays', async () => {
  const failed = fixture(); failed.fetcher.mockRejectedValueOnce(new Error('network outcome unknown'))
  expect(await failed.verify('synthetic-token', expected)).toBe(false)
  expect(await failed.verify('synthetic-token', expected)).toBe(false)
  for (const elapsed of [-1, 8001]) {
    const f = fixture()
    f.fetcher.mockImplementationOnce(async () => { f.advance(elapsed); return Response.json(f.valid) })
    expect(await f.verify('synthetic-token', expected)).toBe(false)
  }
})
