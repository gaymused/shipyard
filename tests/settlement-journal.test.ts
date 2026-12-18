import { describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
import { COMPARE_SETTLEMENT_JOURNAL, settlementJournal, settlementRecovery, type SettlementRedis } from '@/lib/settlement/journal'
const identity = { routeId: 'isolated-fixture', routeVersion: '1', providerId: 'local-only',
  sourceChain: 'source-genesis', destinationChain: 'destination-genesis', messageId: 'one', sourceTransaction: 'original' }
function backend() {
  const records = new Map<string, string>()
  const redis: SettlementRedis = {
    async get(key) { return records.get(key) ?? null },
    async eval(script, keys, args) {
      expect(script).toBe(COMPARE_SETTLEMENT_JOURNAL)
      if ((records.get(keys[0]) ?? '') !== args[0]) return 'conflict'
      records.set(keys[0], args[1]); return 'stored'
    },
  }
  return { redis, records }
}
describe('durable settlement journal contract, isolated backend', () => {
  it('recovers the original route across a process restart and never offers resubmission', async () => {
    const { redis } = backend()
    const event = { identity, observedAt: 1, kind: 'source-confirmed' as const }
    await settlementJournal(redis).append(event)
    const reopened = settlementJournal(redis)
    expect(await reopened.append(event)).toMatchObject({ status: 'source-confirmed', lastObservedAt: 1 })
    const state = await reopened.append({ identity, observedAt: 2, kind: 'unavailable' })
    expect(settlementRecovery(state)).toMatchObject({ identity, action: 'reconcile-original-reference', signingPermitted: false, automaticRetryPermitted: false })
    expect(await reopened.read({ ...identity, providerId: 'other' })).toMatchObject({ status: 'pending' })
  })
  it('rejects conflicting duplicate, stale and unauthenticated destination observations', async () => {
    const journal = settlementJournal(backend().redis)
    await journal.append({ identity, observedAt: 2, kind: 'source-confirmed' })
    await expect(journal.append({ identity, observedAt: 2, kind: 'unavailable' })).rejects.toThrow('Conflicting')
    await expect(journal.append({ identity, observedAt: 1, kind: 'unavailable' })).rejects.toThrow('stale')
    await expect(journal.append({ identity, observedAt: 3, kind: 'destination-verified' })).rejects.toThrow('Independent')
  })
  it('reconciles ambiguous writes by reading, and propagates storage outages', async () => {
    const { redis } = backend(), evalOriginal = redis.eval
    redis.eval = async (...args) => { await evalOriginal(...args); throw Error('timeout') }
    await expect(settlementJournal(redis).append({ identity, observedAt: 1, kind: 'source-confirmed' })).rejects.toThrow('timeout')
    expect(await settlementJournal(redis).read(identity)).toMatchObject({ sourceConfirmed: true })
    redis.get = async () => { throw Error('offline') }
    await expect(settlementJournal(redis).read(identity)).rejects.toThrow('offline')
  })
  it('replays reorg invalidation and rejects corrupted persistence', async () => {
    const { redis, records } = backend(), journal = settlementJournal(redis)
    await journal.append({ identity, observedAt: 1, kind: 'source-confirmed' })
    await journal.append({ identity, observedAt: 2, kind: 'destination-verified', destinationProof: {
      independentlyVerified: true, messageId: identity.messageId, destinationChain: identity.destinationChain } })
    await journal.append({ identity, observedAt: 3, kind: 'reorg', reorgProof: {
      independentlyVerified: true, side: 'source', chain: identity.sourceChain } })
    expect(await settlementJournal(redis).read(identity)).toMatchObject({ sourceConfirmed: false, destinationVerified: false })
    records.set([...records.keys()][0], '{"version":1,"identity":{},"observations":[]}')
    await expect(journal.read(identity)).rejects.toThrow()
  })
  it('bounds contention without dropping updates or retrying transfers', async () => {
    const { redis } = backend()
    redis.eval = vi.fn(async () => 'conflict')
    await expect(settlementJournal(redis).append({ identity, observedAt: 1, kind: 'unavailable' })).rejects.toThrow('Concurrent')
    expect(redis.eval).toHaveBeenCalledTimes(4)
  })
  it('downgrades historical success when the bounded journal is exhausted', async () => {
    const { redis, records } = backend(), journal = settlementJournal(redis)
    await journal.append({ identity, observedAt: 1, kind: 'source-confirmed' })
    const observations = [{ identity, observedAt: 1, kind: 'source-confirmed' },
      { identity, observedAt: 2, kind: 'destination-verified', destinationProof: {
        independentlyVerified: true, messageId: identity.messageId, destinationChain: identity.destinationChain } },
      ...Array.from({ length: 253 }, (_, index) => ({ identity, observedAt: index + 3, kind: 'unavailable' })),
      { identity, observedAt: 256, kind: 'destination-verified', destinationProof: {
        independentlyVerified: true, messageId: identity.messageId, destinationChain: identity.destinationChain } }]
    records.set([...records.keys()][0], JSON.stringify({ version: 1, identity, observations }))
    expect(await journal.read(identity)).toMatchObject({ sourceConfirmed: false, destinationVerified: false, availability: 'unknown' })
    expect(await journal.append(observations[255] as Parameters<typeof journal.append>[0]))
      .toMatchObject({ sourceConfirmed: false, destinationVerified: false, availability: 'unknown' })
    await expect(journal.append({ identity, observedAt: 257, kind: 'unavailable' })).rejects.toThrow('limit')
  })
})
