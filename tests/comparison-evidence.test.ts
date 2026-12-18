import { expect, it, vi } from 'vitest'
import { keccak256, toHex } from 'viem'
import { assertComparisonCurrent, checkComparisonSource, comparisonCanPrepare } from '@/lib/genlayer/comparison'
import type { RuntimeValidation } from '@/lib/genlayer/validation'
const source = 'contract fixture'
const first = `studionet:0x${'a'.repeat(64)}`
const second = `studionet:0x${'b'.repeat(64)}`
const result: RuntimeValidation = { network: 'studionet', sourceHash: keccak256(toHex(source)),
  checkedAt: new Date(1000).toISOString(), status: 'schema-checked', errors: [], warnings: [],
  schema: { ctor: { params: [], kwparams: {} }, methods: {} } as RuntimeValidation['schema'] }
function dependencies() {
  return { identity: vi.fn(async () => first), validate: vi.fn(async () => structuredClone(result)), now: () => 1000 }
}
it('binds schema to exact source, network, matching identity and a bounded freshness window', async () => {
  const check = await checkComparisonSource(source, 'studionet', dependencies())
  expect(comparisonCanPrepare(check, source, 'studionet', 1000)).toBe(true)
  expect(comparisonCanPrepare(check, source + 'changed', 'studionet', 1000)).toBe(false)
  expect(comparisonCanPrepare(check, source, 'studio-dev', 1000)).toBe(false)
  expect(comparisonCanPrepare(check, source, 'studionet', 121000)).toBe(false)
  expect(comparisonCanPrepare(check, source, 'studionet', 999)).toBe(false)
})
it('retains schema-only diagnostics but never enables preparation with missing or reset identity', async () => {
  const unavailable = dependencies(); unavailable.identity.mockRejectedValue(new Error('unsupported'))
  const check = await checkComparisonSource(source, 'studionet', unavailable)
  expect(check.result.status).toBe('schema-checked')
  expect(comparisonCanPrepare(check, source, 'studionet', 1000)).toBe(false)
  const reset = dependencies(); reset.identity.mockResolvedValueOnce(first).mockResolvedValueOnce(second)
  expect(comparisonCanPrepare(await checkComparisonSource(source, 'studionet', reset), source, 'studionet', 1000)).toBe(false)
})
it('rechecks identity and freshness after an asynchronous preparation check', async () => {
  const check = await checkComparisonSource(source, 'studionet', dependencies())
  await expect(assertComparisonCurrent(check, source, 'studionet', async () => second, () => 1000)).rejects.toThrow('environment changed')
  const clock = vi.fn().mockReturnValueOnce(1000).mockReturnValueOnce(121000)
  await expect(assertComparisonCurrent(check, source, 'studionet', async () => first, clock)).rejects.toThrow('expired')
  await expect(assertComparisonCurrent(check, source, 'studionet', async () => first, () => 1000)).resolves.toBeUndefined()
})

it('counts time spent acquiring evidence against its validity window', async () => {
  const slow = dependencies()
  let now = 1000
  slow.now = () => now
  slow.validate.mockImplementation(async () => { now = 121000; return structuredClone(result) })
  const check = await checkComparisonSource(source, 'studionet', slow)
  expect(check.checkedAt).toBe(1000)
  expect(comparisonCanPrepare(check, source, 'studionet', now)).toBe(false)
})
