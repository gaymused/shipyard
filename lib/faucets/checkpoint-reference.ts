import 'server-only'
import { BLOCKCHAINS } from '@/lib/genlayer/networks'
import { COMPARE_SETTLEMENT_JOURNAL, type SettlementRedis } from '@/lib/settlement/journal'
import type { CheckpointReference } from './checkpoint-acquisition'

export const CHECKPOINT_REFERENCE_KEY = 'shipyard:faucet:checkpoint-reference:v1'
type State = { version: 1; chainId: 4221; genesisHash: string; review: string; policyDigest: string;
  revision: number; reference: CheckpointReference; observedAt: number; invalidated: null | { at: number; reason: string } }
type Candidate = { status: 'observed-candidate'; executionEnabled: false; policyDigest: string; checkedAt: number;
  header: Record<string, unknown>; nextReference: CheckpointReference }
const chain = BLOCKCHAINS['genlayer-testnet']
const hash = (v: unknown) => typeof v === 'string' && /^0x[0-9a-f]{64}$/.test(v) && !/^0x0+$/.test(v)
const stamp = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0
const label = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9_.:/-]{8,256}$/.test(v)
function height(v: unknown) { if (typeof v !== 'string' || !/^0x[1-9a-f][0-9a-f]{0,15}$/.test(v)) throw Error(); return BigInt(v) }
function reference(r: CheckpointReference, floor = true) {
  if (!r || !hash(r.hash) || !hash(r.l1Hash)) throw Error()
  height(r.number)
  if (floor && (height(r.number) < BigInt(chain.settlementCheckpoint.height) ||
      (r.number === chain.settlementCheckpoint.height && r.hash !== chain.settlementCheckpoint.hash))) throw Error()
  height(r.l1Number)
}
function validate(s: State) {
  if (!s || s.version !== 1 || s.chainId !== 4221 || s.genesisHash !== chain.genesisHash || !label(s.review) || !hash(s.policyDigest) ||
      !Number.isSafeInteger(s.revision) || s.revision < 1 || !stamp(s.observedAt) ||
      (s.invalidated !== null && (!s.invalidated || !stamp(s.invalidated.at) || !label(s.invalidated.reason)))) throw Error()
  reference(s.reference)
  return s
}
/** Offline provisioning value only. Missing or evicted storage is never initialized. */
export function initialCheckpointReference(input: { review: string; policyDigest: string; reference: CheckpointReference; observedAt: number }) {
  return JSON.stringify(validate({ ...structuredClone(input), version: 1, chainId: 4221, genesisHash: chain.genesisHash, revision: 1, invalidated: null }))
}
/** Internal persistence only. Acquisition and policy qualification are independent
 * prerequisites. No policy installation, reset, signer or public route exists.
 * Unknown writes must be reconciled by reading; never retried automatically. */
export function checkpointReferenceStore(store: SettlementRedis, config: { review: string; policyDigest: string; maximumAgeMs: number; now?: () => number }) {
  const get = store.get.bind(store), evaluate = store.eval.bind(store)
  const { review, policyDigest, maximumAgeMs } = config, now = config.now ?? Date.now
  if (!label(review) || !hash(policyDigest) || !Number.isSafeInteger(maximumAgeMs) || maximumAgeMs < 1000 || maximumAgeMs > 86400000) throw Error('Reviewed reference policy required.')
  async function load() {
    const raw = await get(CHECKPOINT_REFERENCE_KEY)
    if (typeof raw !== 'string' || Buffer.byteLength(raw) > 8192) throw Error()
    const state = validate(JSON.parse(raw) as State)
    if (state.review !== review || state.policyDigest !== policyDigest) throw Error()
    return { raw, state }
  }
  const fresh = (s: State, at: number) => stamp(at) && at >= s.observedAt && at - s.observedAt <= maximumAgeMs
  async function cas(raw: string, state: State) {
    validate(state)
    if (state.revision >= Number.MAX_SAFE_INTEGER) throw Error()
    const at = now()
    if (!stamp(at) || at < state.observedAt) throw Error()
    const result = await evaluate(COMPARE_SETTLEMENT_JOURNAL, [CHECKPOINT_REFERENCE_KEY], [raw, JSON.stringify(state)])
    const finished = now()
    if (!stamp(finished) || finished < at || (!state.invalidated && !fresh(state, finished))) throw Error()
    if (result !== 'stored' && result !== 'conflict') throw Error()
    return result === 'stored'
  }
  return {
    async read() {
      try { const { state } = await load(); return { ...structuredClone(state), current: state.invalidated === null && fresh(state, now()), executionEnabled: false as const } }
      catch { return null }
    },
    async invalidate(reason: string): Promise<'invalidated' | 'conflict' | 'unknown'> {
      try {
        if (!label(reason)) return 'unknown'
        const { raw, state } = await load()
        if (state.invalidated) return 'invalidated'
        const at = now(); if (!stamp(at) || at < state.observedAt) return 'unknown'
        return await cas(raw, { ...state, revision: state.revision + 1, invalidated: { at, reason } }) ? 'invalidated' : 'conflict'
      } catch { return 'unknown' }
    },
    async advance(acquire: (prior: Readonly<CheckpointReference>) => Promise<Candidate | null>): Promise<'stored' | 'denied' | 'invalidated' | 'conflict' | 'unknown'> {
      try {
        const { raw, state } = await load(), started = now()
        if (state.invalidated || !fresh(state, started)) return 'denied'
        const result = await acquire(Object.freeze(structuredClone(state.reference)))
        const c = result === null ? null : structuredClone(result), finished = now()
        if (!c || c.status !== 'observed-candidate' || c.executionEnabled !== false || c.policyDigest !== policyDigest ||
            !stamp(finished) || finished < started || !fresh(state, finished) || !stamp(c.checkedAt) || c.checkedAt < started || c.checkedAt > finished ||
            finished - c.checkedAt > maximumAgeMs) return 'denied'
        reference(c.nextReference, false)
        if (c.header.number !== c.nextReference.number || c.header.hash !== c.nextReference.hash) return 'denied'
        const old = state.reference, next = c.nextReference
        if ((next.number === old.number && next.hash !== old.hash) || (next.l1Number === old.l1Number && next.l1Hash !== old.l1Hash)) {
          return await cas(raw, { ...state, revision: state.revision + 1, invalidated: { at: finished, reason: 'checkpoint-conflict' } }) ? 'invalidated' : 'conflict'
        }
        if (height(next.number) < height(old.number) || height(next.l1Number) < height(old.l1Number) ||
            (next.number === old.number && next.l1Number === old.l1Number)) return 'denied'
        reference(next)
        return await cas(raw, { ...state, revision: state.revision + 1, reference: next, observedAt: c.checkedAt }) ? 'stored' : 'conflict'
      } catch { return 'unknown' }
    },
  }
}
