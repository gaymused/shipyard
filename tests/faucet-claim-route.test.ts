import { expect, it, vi } from 'vitest'
import { publicFaucetClaimHandler } from '@/lib/faucets/claim-route'
const origin = 'https://staging.example.test'
const id = 'synthetic-claim-request-01'
function fixture() {
  const submit = vi.fn(async () => ({ status: 'broadcast', transactionHash: `0x${'a'.repeat(64)}` }))
  const deps = { origin: () => origin, rateLimit: vi.fn(async () => ({ allowed: true, unavailable: false })),
    applicant: vi.fn(async (): Promise<object | null> => ({ accountDigest: `0x${'b'.repeat(64)}`, wallet: `0x${'1'.repeat(40)}`, githubCreatedAt: 0 })),
    operation: vi.fn(async () => ({ submit })) }
  const handler = publicFaucetClaimHandler({ ...deps, applicant: async () => await deps.applicant() as { accountDigest: string; wallet: string; githubCreatedAt: number } | null })
  const request = (body: unknown = { requestId: id }, sender = origin) => new Request(`${origin}/api/faucet/claim`, {
    method: 'POST', headers: { origin: sender, 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return { deps, submit, handler, request }
}
it('passes only the request binding to the trusted server operation and exposes no private identity', async () => {
  const f = fixture(), response = await f.handler(f.request())
  expect(response.status).toBe(202)
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(f.submit).toHaveBeenCalledWith(id, { requestId: id })
  expect(await response.json()).toEqual({ status: 'broadcast', transactionHash: `0x${'a'.repeat(64)}` })
})
it('rejects foreign origins before authentication or durable operations', async () => {
  const f = fixture()
  expect((await f.handler(f.request(undefined, 'https://foreign.test'))).status).toBe(403)
  expect(f.deps.applicant).not.toHaveBeenCalled()
  expect(f.deps.operation).not.toHaveBeenCalled()
})
it.each(['recipient', 'amount', 'chainId', 'nonce', 'fee', 'signer', 'finality', 'transactionHash'])('rejects client supplied %s', async field => {
  const f = fixture()
  expect((await f.handler(f.request({ requestId: id, [field]: 'untrusted' }))).status).toBe(400)
  expect(f.submit).not.toHaveBeenCalled()
})
it('requires joint authentication, durable quotas and qualified operation binding', async () => {
  const f = fixture(); f.deps.applicant.mockResolvedValueOnce(null)
  expect((await f.handler(f.request())).status).toBe(401)
  f.deps.rateLimit.mockResolvedValueOnce({ allowed: false, unavailable: true })
  expect((await f.handler(f.request())).status).toBe(503)
  f.deps.operation.mockResolvedValueOnce(null as never)
  expect((await f.handler(f.request())).status).toBe(503)
  expect(f.submit).not.toHaveBeenCalled()
})
it('keeps uncertain outcomes pending without retrying and sanitizes unknown backend results', async () => {
  const f = fixture(); f.submit.mockResolvedValueOnce({ status: 'unknown' } as never)
  const response = await f.handler(f.request())
  expect(response.status).toBe(202); expect(await response.json()).toEqual({ status: 'unknown' })
  expect(f.submit).toHaveBeenCalledTimes(1)
  f.submit.mockResolvedValueOnce({ status: 'secret-provider-error' } as never)
  expect((await f.handler(f.request())).status).toBe(503)
})
it('rejects non-JSON and oversized input before operation lookup', async () => {
  const f = fixture()
  expect((await f.handler(new Request(`${origin}/api/faucet/claim`, { method: 'POST', headers: { origin, 'content-type': 'text/plain' }, body: 'bad' }))).status).toBe(415)
  expect((await f.handler(f.request({ requestId: 'x'.repeat(2048) }))).status).toBe(413)
  expect(f.deps.operation).not.toHaveBeenCalled()
})
it.each([null, 'text/plain', 'application/problem+json', 'application/json; charset=iso-8859-1',
  'application/json; charset=utf-8; extra=value', 'application/json; charset='])('rejects unsupported media %s even with valid JSON', async media => {
  const f = fixture()
  const request = new Request(`${origin}/api/faucet/claim`, { method: 'POST',
    headers: { origin, ...(media === null ? {} : { 'content-type': media }) }, body: JSON.stringify({ requestId: 'valid-json-request-20261221' }) })
  if (media === null) request.headers.delete('content-type')
  const response = await f.handler(request)
  expect(response.status).toBe(415)
  expect(f.deps.operation).not.toHaveBeenCalled()
  expect(f.submit).not.toHaveBeenCalled()
})
