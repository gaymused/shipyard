import { verifyContractProof, type ContractProof, type ContractProofPolicy, type ProofReader } from './contract-proof'

/** Trusted, independently reviewed contract metadata. This references existing
 * blockchain identity; it is not another network registry or route allowlist. */
export interface SecurityContractRevision {
  revision: number
  policy: ContractProofPolicy
  sourceDigest: string
  evidenceReference: string
  independentlyReviewedAt: number
  expiresAt: number
}
type RecordState = {
  metadata: SecurityContractRevision
  status: 'unverified' | 'qualified-observation' | 'unavailable' | 'invalidated'
  proof: ContractProof | null
  invalidatedAt: number | null
  invalidatedReview: string | null
  observedExpiresAt: number
}
const label = (value: unknown) => typeof value === 'string' && /^[a-zA-Z0-9:._/-]{1,256}$/.test(value)
const hash = (value: unknown) => typeof value === 'string' && /^0x[0-9a-f]{64}$/i.test(value) && !/^0x0+$/i.test(value)

/** Bounded local registry. Nothing is operationally enabled by a verified pinned
 * observation. No persistence or restore API: a process restart starts unverified.
 * Hosted use requires a qualified durable monotonic revision/invalidation store.
 * The owner must retain this instance across configuration rollbacks. */
export function securityContractRegistry(now: () => number = Date.now) {
  const records = new Map<string, RecordState>()
  const clock = () => {
    const value = now()
    if (!Number.isSafeInteger(value) || value < 0) throw Error('Invalid registry clock.')
    return value
  }
  return {
    install(input: SecurityContractRevision) {
      const metadata = structuredClone(input), time = clock(), id = metadata.policy.id
      if (!label(id) || !label(metadata.policy.version) || !label(metadata.policy.reviewReference) ||
          !label(metadata.evidenceReference) || !hash(metadata.sourceDigest) ||
          !Number.isSafeInteger(metadata.revision) || metadata.revision < 1 ||
          !Number.isSafeInteger(metadata.independentlyReviewedAt) || metadata.independentlyReviewedAt < 0 ||
          metadata.independentlyReviewedAt > time || !Number.isSafeInteger(metadata.expiresAt) ||
          metadata.expiresAt <= time || metadata.expiresAt - metadata.independentlyReviewedAt > 86400000)
        throw Error('Invalid security contract revision.')
      const previous = records.get(id)
      if ((!previous && records.size >= 128) || (previous && metadata.revision <= previous.metadata.revision))
        throw Error('Registry capacity or monotonic revision violation.')
      if (previous?.invalidatedAt !== null && previous?.invalidatedAt !== undefined &&
          (metadata.independentlyReviewedAt <= previous.invalidatedAt ||
            metadata.policy.reviewReference === previous.invalidatedReview))
        throw Error('A fresh independent review is required after invalidation.')
      records.set(id, { metadata, status: 'unverified', proof: null,
        invalidatedAt: previous?.invalidatedAt ?? null, invalidatedReview: previous?.invalidatedReview ?? null,
        observedExpiresAt: 0 })
    },
    async observe(id: string, readers: readonly ProofReader[]) {
      const current = records.get(id)
      if (!current || current.status === 'invalidated') return false
      const time = clock()
      if (time < current.metadata.independentlyReviewedAt || time >= current.metadata.expiresAt) {
        current.status = 'unavailable'; return false
      }
      const timestamps: bigint[] = []
      const boundedReaders = readers.map(reader => ({ providerId: reader.providerId,
        chainId: () => reader.chainId(), code: (address: string, number: bigint) => reader.code(address, number),
        storage: (address: string, slot: string, number: bigint) => reader.storage(address, slot, number),
        block: async (number: bigint) => {
        const block = await reader.block(number)
        if (number === current.metadata.policy.pinnedBlock.number) timestamps.push(block.timestamp)
        return block
      } }))
      const proof = await verifyContractProof(current.metadata.policy, boundedReaders, time, clock)
      // Installing a new revision while reads are pending cannot qualify it.
      if (records.get(id) !== current || records.get(id)?.status === 'invalidated') return false
      const finished = clock()
      current.proof = proof
      current.observedExpiresAt = timestamps.length && timestamps.every(value => typeof value === 'bigint' && value >= 0n && value <= BigInt(Number.MAX_SAFE_INTEGER) / 1000n)
        ? Math.min(...timestamps.map(value => Number(value * 1000n))) + current.metadata.policy.maxBlockAgeMs : 0
      if (proof.status === 'mismatch') {
        current.status = 'invalidated'; current.invalidatedAt = finished
        current.invalidatedReview = current.metadata.policy.reviewReference
      } else current.status = proof.status === 'verified-observation' && finished >= time &&
        finished < current.metadata.expiresAt && finished < current.observedExpiresAt ? 'qualified-observation' : 'unavailable'
      return current.status === 'qualified-observation'
    },
    inspect(id: string) {
      const current = records.get(id)
      if (!current) return null
      const time = clock(), snapshot = structuredClone(current)
      if (snapshot.status === 'qualified-observation' &&
          (time < snapshot.metadata.independentlyReviewedAt || time >= snapshot.metadata.expiresAt ||
            time >= snapshot.observedExpiresAt || !snapshot.proof || time < snapshot.proof.checkedAt ||
            time - snapshot.proof.checkedAt > snapshot.metadata.policy.maxBlockAgeMs)) snapshot.status = 'unavailable'
      return { ...snapshot, executionEnabled: false as const }
    },
  }
}
