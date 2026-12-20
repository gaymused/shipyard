import { beforeEach, expect, it, vi, type Mock } from 'vitest'
import { retainPublicFaucetAdmission, consumePublicFaucetAdmission } from '@/lib/faucets/public-admission'

const identity = { accountDigest: `0x${'a'.repeat(64)}`, wallet: `0x${'1'.repeat(40)}`, githubCreatedAt: 1 }
const origin = 'https://example.test', request = 'synthetic-request-01', at = 1700000000000
let values: Map<string, string>
let store: {
  get: Mock<(key: string) => Promise<unknown>>
  set: Mock<(key: string, value: string, options: { nx: true; ex: number }) => Promise<unknown>>
  eval: Mock<(script: string, keys: string[], args: string[]) => Promise<unknown>>
}
beforeEach(() => {
  values = new Map()
  store = {
    get: vi.fn<(key: string) => Promise<unknown>>(async (key: string) => values.get(key) ?? null),
    set: vi.fn<(key: string, value: string, options: { nx: true; ex: number }) => Promise<unknown>>(async (key: string, value: string) => { if (values.has(key)) return null; values.set(key, value); return 'OK' }),
    eval: vi.fn<(script: string, keys: string[], args: string[]) => Promise<unknown>>(async (_script: string, keys: string[], args: string[]) => {
      if (values.get(keys[0]) !== args[0]) return 'denied'
      values.delete(keys[0]); return 'consumed'
    }),
  }
})
it('retains a bounded request and permits only one concurrent consumer', async () => {
  expect(await retainPublicFaucetAdmission(store, request, identity, origin, at)).toBe(true)
  expect(store.set).toHaveBeenCalledWith(expect.any(String), expect.any(String), { nx: true, ex: 300 })
  expect(await retainPublicFaucetAdmission(store, request, identity, origin, at)).toBe(false)
  const outcomes = await Promise.all(Array.from({ length: 8 }, () => consumePublicFaucetAdmission(store, request, identity, origin, at + 1)))
  expect(outcomes.filter(Boolean)).toHaveLength(1)
  expect(await consumePublicFaucetAdmission(store, request, identity, origin, at + 2)).toBe(false)
})
it('binds account, wallet, origin and request without consuming on disagreement', async () => {
  await retainPublicFaucetAdmission(store, request, identity, origin, at)
  expect(await consumePublicFaucetAdmission(store, request, { ...identity, accountDigest: `0x${'b'.repeat(64)}` }, origin, at)).toBe(false)
  expect(await consumePublicFaucetAdmission(store, request, { ...identity, wallet: `0x${'2'.repeat(40)}` }, origin, at)).toBe(false)
  expect(await consumePublicFaucetAdmission(store, request, identity, 'https://other.test', at)).toBe(false)
  expect(await consumePublicFaucetAdmission(store, 'other-request-0001', identity, origin, at)).toBe(false)
  expect(store.eval).not.toHaveBeenCalled()
  expect(await consumePublicFaucetAdmission(store, request, identity, origin, at + 1)).toBe(true)
})
it.each(['chainId', 'genesisHash', 'issuedAt', 'expiresAt'])('rejects corrupted deployment/time binding: %s', async field => {
  await retainPublicFaucetAdmission(store, request, identity, origin, at)
  const [key, raw] = [...values][0], record = JSON.parse(raw)
  record[field] = field === 'genesisHash' ? `0x${'b'.repeat(64)}` : field === 'chainId' ? 1 : record[field] + 1
  values.set(key, JSON.stringify(record))
  expect(await consumePublicFaucetAdmission(store, request, identity, origin, at)).toBe(false)
  expect(store.eval).not.toHaveBeenCalled()
})
it('rejects future, expired and missing admissions', async () => {
  expect(await consumePublicFaucetAdmission(store, request, identity, origin, at)).toBe(false)
  await retainPublicFaucetAdmission(store, request, identity, origin, at)
  expect(await consumePublicFaucetAdmission(store, request, identity, origin, at - 1)).toBe(false)
  expect(await consumePublicFaucetAdmission(store, request, identity, origin, at + 300000)).toBe(false)
})
it('denies altered storage between read and atomic consumption', async () => {
  await retainPublicFaucetAdmission(store, request, identity, origin, at)
  store.eval.mockImplementationOnce(async () => 'denied')
  expect(await consumePublicFaucetAdmission(store, request, identity, origin, at)).toBe(false)
})
it('fails closed on malformed storage and uncertain reads or writes', async () => {
  store.get.mockResolvedValueOnce('{invalid')
  expect(await consumePublicFaucetAdmission(store, request, identity, origin, at)).toBe(false)
  store.get.mockRejectedValueOnce(new Error('synthetic unavailable'))
  expect(await consumePublicFaucetAdmission(store, request, identity, origin, at)).toBe(false)
  await retainPublicFaucetAdmission(store, request, identity, origin, at)
  store.eval.mockRejectedValueOnce(new Error('synthetic ambiguous write'))
  expect(await consumePublicFaucetAdmission(store, request, identity, origin, at)).toBe(false)
  expect(store.eval).toHaveBeenCalledTimes(1)
})
it('does not store invalid request, identity or insecure origin', async () => {
  expect(await retainPublicFaucetAdmission(store, 'short', identity, origin, at)).toBe(false)
  expect(await retainPublicFaucetAdmission(store, request, { ...identity, wallet: 'invalid' }, origin, at)).toBe(false)
  expect(await retainPublicFaucetAdmission(store, request, identity, 'http://example.test', at)).toBe(false)
  expect(store.set).not.toHaveBeenCalled()
})
