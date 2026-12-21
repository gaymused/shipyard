import 'server-only'
import { keccak256, toHex } from 'viem'
import { verifyHyperlaneSettlement, type HyperlaneReaderObservation, type HyperlaneSettlementPolicy } from './hyperlane-settlement'
import { settlementJournal, settlementRecovery, COMPARE_SETTLEMENT_JOURNAL, type SettlementRedis } from '@/lib/settlement/journal'
import { settlementReplayKey } from '@/lib/settlement/monitor'

const encode = (value: unknown) => JSON.stringify(value, (_, item) => typeof item === 'bigint' ? item.toString() : item)
type Packet = { source: HyperlaneReaderObservation[]; destination: HyperlaneReaderObservation[] }
const binding = (packet: Packet) => encode([packet.source, packet.destination].map(side => side.map(o => ({
  providerId: o.providerId, chainId: o.chainId, genesisHash: o.genesisHash, canonical: o.canonical, receipt: o.receipt, credit: o.credit,
}))))
/** Unbound monitoring only. Provider/policy authentication belongs to the qualified
 * server host. One immutable packet per original identity bounds retained evidence.
 * A new policy cannot overwrite the old packet. Policy renewal needs a separately
 * reviewed archived-revision migration; this primitive does not supply one.
 * No signer or execution authority. */
export function hyperlaneSettlementMonitor(policy: HyperlaneSettlementPolicy, redis: SettlementRedis, dependencies: {
  authorizeMonitoring: () => Promise<boolean>
  observe: (signal: AbortSignal) => Promise<Packet>
  now: () => number
}) {
  const pinned = structuredClone(policy), identity = structuredClone(pinned.identity)
  const policyDigest = keccak256(toHex(encode(pinned)))
  const evidenceKey = `shipyard:bridge:hyperlane:evidence:v1:${keccak256(toHex(settlementReplayKey(identity)))}`
  const journal = settlementJournal(redis)
  async function bounded<T>(work: () => Promise<T>, milliseconds = 5000): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined
    try { return await Promise.race([Promise.resolve().then(work), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Error('Monitoring timeout.')), milliseconds)
    })]) } finally { if (timer !== undefined) clearTimeout(timer) }
  }
  function decode(raw: unknown) {
    if (typeof raw !== 'string' || new TextEncoder().encode(raw).length > 2 * 1024 * 1024) throw Error('Evidence unavailable.')
    const archive = JSON.parse(raw, (key, value) => ['number','blockNumber','before','after'].includes(key) && typeof value === 'string' && /^(0|[1-9][0-9]*)$/.test(value) ? BigInt(value) : value)
    // Policy includes a bigint amount, outside the observation numeric fields.
    if (archive?.policy && typeof archive.policy.amount === 'string') archive.policy.amount = BigInt(archive.policy.amount)
    if (archive.version !== 1 || archive.policyDigest !== policyDigest || encode(archive.policy) !== encode(pinned)) throw Error('Evidence policy changed.')
    const verified = verifyHyperlaneSettlement({ policy: pinned, source: archive.source, destination: archive.destination, now: archive.now })
    if (verified.status !== 'verified') throw Error('Invalid retained evidence.')
    return { archive: archive as Packet & { now: number }, verified }
  }
  return {
    /** Historical evidence only. Current validity always requires fresh readers. */
    async retained() {
      try {
        if (await bounded(dependencies.authorizeMonitoring, 1000) !== true) throw Error()
        const raw = await bounded(() => redis.get(evidenceKey)), { archive } = decode(raw)
        return { status: 'historical' as const, evidenceKey, policyDigest, identity: structuredClone(identity),
          packet: structuredClone(archive), executionEnabled: false as const }
      } catch { return { status: 'unknown' as const, executionEnabled: false as const } }
    },
    async reconcile() {
      const controller = new AbortController()
      try {
        if (await bounded(dependencies.authorizeMonitoring, 1000) !== true) throw Error()
        const packet = structuredClone(await bounded(() => dependencies.observe(controller.signal), 15000)), now = dependencies.now()
        const current = verifyHyperlaneSettlement({ policy: pinned, source: packet.source, destination: packet.destination, now })
        if (current.status !== 'verified' || await bounded(dependencies.authorizeMonitoring, 1000) !== true) throw Error()
        let raw = await bounded(() => redis.get(evidenceKey))
        if (raw === null) {
          const serialized = encode({ version: 1, policy: pinned, policyDigest, source: packet.source, destination: packet.destination, now })
          if (new TextEncoder().encode(serialized).length > 2 * 1024 * 1024) throw Error()
          if (await bounded(() => redis.eval(COMPARE_SETTLEMENT_JOURNAL, [evidenceKey], ['', serialized])) !== 'stored') throw Error()
          raw = await bounded(() => redis.get(evidenceKey))
          if (raw !== serialized) throw Error()
        }
        const { archive, verified } = decode(raw)
        if (binding(archive) !== binding(packet) || await bounded(dependencies.authorizeMonitoring, 1000) !== true) throw Error('Original protocol receipts changed.')
        let state
        for (const event of verified.observations) {
          if (settlementReplayKey(event.identity) !== settlementReplayKey(identity)) throw Error()
          state = await bounded(() => journal.append(event))
        }
        return { status: 'recorded' as const, state: state!, evidenceKey, policyDigest, checkedAt: now,
          recovery: settlementRecovery(state!), executionEnabled: false as const }
      } catch {
        return { status: 'unknown' as const, identity: structuredClone(identity),
          action: 'reconcile-original-reference' as const, executionEnabled: false as const }
      } finally { controller.abort() }
    },
  }
}
