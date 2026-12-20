import { expect, it } from 'vitest'
import { checkpointReferenceStore, initialCheckpointReference, CHECKPOINT_REFERENCE_KEY } from '@/lib/faucets/checkpoint-reference'
import { COMPARE_SETTLEMENT_JOURNAL } from '@/lib/settlement/journal'
import { BLOCKCHAINS } from '@/lib/genlayer/networks'
const h = (s: string) => `0x${s.repeat(64)}`
const pin = BLOCKCHAINS['genlayer-testnet'].settlementCheckpoint
const prior = { number: pin.height, hash: pin.hash, l1Number: '0x100', l1Hash: h('a') }
const config = { review: 'synthetic-review', policyDigest: h('b'), maximumAgeMs: 10000, now: () => 2000 }
function setup() {
  let raw: unknown = initialCheckpointReference({ review: config.review, policyDigest: config.policyDigest, reference: prior, observedAt: 1000 }), lost = false, writes = 0
  const storage = { get: async () => raw, eval: async (script: string, keys: string[], args: string[]) => {
    expect(script).toBe(COMPARE_SETTLEMENT_JOURNAL); expect(keys).toEqual([CHECKPOINT_REFERENCE_KEY]); writes++
    if (raw !== args[0]) return 'conflict'
    raw = args[1]; if (lost) throw Error('Unknown committed response'); return 'stored'
  } }
  return { storage, read: () => raw, change: (v: unknown) => { raw = v }, lose: () => { lost = true }, writes: () => writes,
    service: checkpointReferenceStore(storage, config) }
}
const candidate = () => { const nextReference = { ...prior, number: `0x${(BigInt(prior.number) + 1n).toString(16)}`, hash: h('c'), l1Number: '0x101', l1Hash: h('d') }
  return { status: 'observed-candidate' as const, executionEnabled: false as const, policyDigest: config.policyDigest, checkedAt: 2000,
    header: { number: nextReference.number, hash: nextReference.hash }, nextReference } }
it('permits one of eight concurrent CAS advances and retains reference across reconnect', async () => {
  const x = setup(), results = await Promise.all(Array.from({ length: 8 }, () => x.service.advance(async () => candidate())))
  expect(results.filter(x => x === 'stored')).toHaveLength(1)
  expect(results.filter(x => x === 'conflict')).toHaveLength(7)
  expect(await checkpointReferenceStore(x.storage, config).read()).toMatchObject({ reference: candidate().nextReference, observedAt: 2000, revision: 2 })
})
it('never initializes missing, malformed or changed-policy storage', async () => {
  for (const raw of [null, '{}', 'broken', JSON.stringify({ ...JSON.parse(String(setup().read())), policyDigest: h('f') })]) {
    const x = setup(); x.change(raw)
    expect(await x.service.read()).toBeNull(); expect(await x.service.advance(async () => candidate())).toBe('unknown'); expect(x.writes()).toBe(0)
  }
})
it.each(['number', 'l1Number'] as const)('retains sticky invalidation on conflicting %s', async field => {
  const x = setup(), c = candidate(); c.nextReference[field] = prior[field]
  c.header = { number: c.nextReference.number, hash: c.nextReference.hash }
  expect(await x.service.advance(async () => c)).toBe('invalidated')
  expect(await checkpointReferenceStore(x.storage, config).read()).toMatchObject({ current: false, invalidated: { reason: 'checkpoint-conflict' } })
  expect(await x.service.advance(async () => candidate())).toBe('denied')
})
it('denies rollback, stale/future state, replay and changed candidate binding', async () => {
  for (const mutate of [
    (c: ReturnType<typeof candidate>) => { c.nextReference.l1Number = '0xff' },
    (c: ReturnType<typeof candidate>) => { c.checkedAt = 3000 },
    (c: ReturnType<typeof candidate>) => { c.policyDigest = h('f') },
    (c: ReturnType<typeof candidate>) => { c.nextReference = { ...prior }; c.header = { number: prior.number, hash: prior.hash } },
  ]) { const x = setup(), c = candidate(); mutate(c); expect(await x.service.advance(async () => c)).toBe('denied'); expect(x.writes()).toBe(0) }
  for (const now of [500, 12000]) {
    const x = setup(), s = checkpointReferenceStore(x.storage, { ...config, now: () => now })
    expect((await s.read())?.current).toBe(false); expect(await s.advance(async () => candidate())).toBe('denied')
  }
})
it('retains a committed unknown response without retry and allows read-only reconciliation', async () => {
  const x = setup(); x.lose()
  expect(await x.service.advance(async () => candidate())).toBe('unknown'); expect(x.writes()).toBe(1)
  expect(await checkpointReferenceStore(x.storage, config).read()).toMatchObject({ revision: 2, reference: candidate().nextReference })
})
it('invalidates explicitly and never renews observation age on reads', async () => {
  const x = setup(); expect(await x.service.invalidate('emergency-disable')).toBe('invalidated')
  expect(await x.service.invalidate('new-reason')).toBe('invalidated'); expect(x.writes()).toBe(1)
  expect(await x.service.read()).toMatchObject({ observedAt: 1000, invalidated: { reason: 'emergency-disable' }, current: false })
})
it('denies an observation that becomes stale while acquisition is pending', async () => {
  const x = setup(); let at = 2000
  const service = checkpointReferenceStore(x.storage, { ...config, now: () => at })
  expect(await service.advance(async () => { at = 12000; return candidate() })).toBe('denied'); expect(x.writes()).toBe(0)
})
it('classifies malformed committed CAS responses as unknown and never retries', async () => {
  for (const malformed of [null, undefined, {}, 'unexpected']) {
    const x = setup(), original = x.storage.eval
    x.storage.eval = async (...args) => { await original(...args); return malformed as never }
    const service = checkpointReferenceStore(x.storage, config)
    expect(await service.advance(async () => candidate())).toBe('unknown')
    expect(x.writes()).toBe(1); expect((await service.read())?.revision).toBe(2)
  }
})
it('returns unknown after a committed write whose response arrives after expiry', async () => {
  const x = setup(), original = x.storage.eval; let at = 2000
  x.storage.eval = async (...args) => { const result = await original(...args); at = 13000; return result }
  const service = checkpointReferenceStore(x.storage, { ...config, now: () => at })
  expect(await service.advance(async () => candidate())).toBe('unknown')
  expect(x.writes()).toBe(1); expect(await service.read()).toMatchObject({ revision: 2, current: false })
})
it('captures transport methods and denies ambiguous concurrent emergency invalidation', async () => {
  const x = setup(), service = x.service
  x.storage.get = async () => { throw Error('Replaced external transport') }
  expect(await service.read()).not.toBeNull()
  const y = setup()
  const results = await Promise.all([y.service.advance(async () => candidate()), y.service.invalidate('emergency-disable')])
  expect(results).toContain('conflict')
  expect((await y.service.read())?.invalidated !== null || (await y.service.read())?.revision === 2).toBe(true)
})
it('fails closed on read failures and uncommitted storage errors without retries', async () => {
  const x = setup()
  const unreadable = checkpointReferenceStore({ ...x.storage, get: async () => { throw Error('Unavailable storage') } }, config)
  expect(await unreadable.read()).toBeNull()
  expect(await unreadable.advance(async () => candidate())).toBe('unknown')
  let attempts = 0
  const unwritable = checkpointReferenceStore({ ...x.storage, eval: async () => { attempts++; throw Error('Write failed') } }, config)
  expect(await unwritable.advance(async () => candidate())).toBe('unknown')
  expect(attempts).toBe(1); expect(await x.service.read()).toMatchObject({ revision: 1, reference: prior })
})
