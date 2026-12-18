import { isAddress, keccak256 } from 'viem'
import type { ChainIdentity } from './policy'

export interface ContractProofPolicy {
  id: string
  version: string
  chain: ChainIdentity
  target: string
  runtimeHash: string
  pinnedBlock: { number: bigint; hash: string }
  maxBlockAgeMs: number
  reviewReference: string
  /** Direct contracts must be explicitly reviewed as direct, never inferred. */
  topology: { kind: 'direct' } | {
    kind: 'proxy'
    implementationSlot: string
    implementation: string
    implementationRuntimeHash: string
    authoritySlot: string
    authorityWord: string
  }
}
export interface ProofReader {
  /** Operator-reviewed independent provider identity; labels alone prove nothing. */
  providerId: string
  chainId(): Promise<number>
  block(number: bigint): Promise<{ hash: string; timestamp: bigint }>
  code(address: string, block: bigint): Promise<string>
  storage(address: string, slot: string, block: bigint): Promise<string>
}
export type ContractProof = {
  status: 'verified-observation' | 'mismatch' | 'unavailable'
  policyId: string
  policyVersion: string
  checkedAt: number
  providerIds: string[]
  reason: string
  blockHash?: string
}
const word = (value: unknown): value is string => typeof value === 'string' && /^0x[0-9a-f]{64}$/i.test(value)
const nonzeroWord = (value: unknown): value is string => word(value) && !/^0x0+$/i.test(value)
const address = (value: unknown): value is string => typeof value === 'string' && isAddress(value) && !/^0x0{40}$/i.test(value)
const bytecodeHash = (code: string) => {
  if (typeof code !== 'string' || !/^0x(?:[0-9a-f]{2}){1,24576}$/i.test(code)) throw new Error('Invalid runtime code.')
  return keccak256(code as `0x${string}`)
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const implementationWord = (value: string) => `0x${'0'.repeat(24)}${value.slice(2).toLowerCase()}`
async function bounded<T>(task: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([task(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Proof read unavailable.')), 5000)
    })])
  } finally { if (timer !== undefined) clearTimeout(timer) }
}

/** Read-only corroboration at an explicitly reviewed block. Does not register or
 * enable routes. The policy, code hashes, topology and provider independence must
 * come from separate trusted review. It does not discover a safe deployment. */
export async function verifyContractProof(policyInput: ContractProofPolicy, readers: readonly ProofReader[], now = Date.now(), elapsedClock = Date.now): Promise<ContractProof> {
  const started = elapsedClock()
  const base: ContractProof = { status: 'unavailable', policyId: '', policyVersion: '', checkedAt: now, providerIds: [], reason: 'invalid-or-unavailable-proof' }
  try {
    const policy = structuredClone(policyInput)
    base.policyId = policy.id; base.policyVersion = policy.version
    if (!Number.isSafeInteger(now) || now < 0 || !policy.id || !policy.version || !policy.reviewReference ||
      ![4221, 61999, 61997, 61127, 11155111, 84532, 421614, 97].includes(policy.chain.chainId) ||
      !nonzeroWord(policy.chain.genesisHash) || !address(policy.target) || !nonzeroWord(policy.runtimeHash) ||
      typeof policy.pinnedBlock.number !== 'bigint' || policy.pinnedBlock.number < 1n || !nonzeroWord(policy.pinnedBlock.hash) ||
      !Number.isSafeInteger(policy.maxBlockAgeMs) || policy.maxBlockAgeMs < 1 || policy.maxBlockAgeMs > 86400000 ||
      !['direct', 'proxy'].includes(policy.topology.kind) || readers.length !== 2 ||
      readers.some(reader => typeof reader.providerId !== 'string' || !reader.providerId.trim()) ||
      readers[0].providerId === readers[1].providerId) return base
    const topology = policy.topology
    if (topology.kind === 'proxy' && (!nonzeroWord(topology.implementationSlot) || !address(topology.implementation) ||
      !nonzeroWord(topology.implementationRuntimeHash) || !nonzeroWord(topology.authoritySlot) ||
      !word(topology.authorityWord) || same(topology.implementationSlot, topology.authoritySlot))) return base
    base.providerIds = readers.map(reader => reader.providerId)
    const observedTimestamps: bigint[] = []
    const checks = await Promise.all(readers.map(reader => bounded(async () => {
      const chainId = await reader.chainId()
      const genesis = await reader.block(0n)
      const before = await reader.block(policy.pinnedBlock.number)
      if (chainId !== policy.chain.chainId || !same(genesis.hash, policy.chain.genesisHash) ||
        !same(before.hash, policy.pinnedBlock.hash)) return false
      if (typeof before.timestamp !== 'bigint' || before.timestamp < 0n ||
        before.timestamp * 1000n > BigInt(now) || BigInt(now) - before.timestamp * 1000n > BigInt(policy.maxBlockAgeMs)) return false
      if (!same(bytecodeHash(await reader.code(policy.target, policy.pinnedBlock.number)), policy.runtimeHash)) return false
      if (topology.kind === 'proxy') {
        const implementation = await reader.storage(policy.target, topology.implementationSlot, policy.pinnedBlock.number)
        const authority = await reader.storage(policy.target, topology.authoritySlot, policy.pinnedBlock.number)
        if (!word(implementation) || !same(implementation, implementationWord(topology.implementation)) ||
          !word(authority) || !same(authority, topology.authorityWord) ||
          !same(bytecodeHash(await reader.code(topology.implementation, policy.pinnedBlock.number)), topology.implementationRuntimeHash)) return false
      }
      const after = await reader.block(policy.pinnedBlock.number)
      observedTimestamps.push(before.timestamp)
      const finished = elapsedClock(), completedAt = now + finished - started
      if (!Number.isSafeInteger(finished) || !Number.isSafeInteger(started) || finished < started ||
        !Number.isSafeInteger(completedAt) ||
        BigInt(completedAt) - before.timestamp * 1000n > BigInt(policy.maxBlockAgeMs)) return false
      return same(after.hash, before.hash) && after.timestamp === before.timestamp
    })))
    const finished = elapsedClock(), completedAt = now + finished - started
    if (!Number.isSafeInteger(finished) || finished < started || !Number.isSafeInteger(completedAt)) return base
    const current = checks.every(Boolean) && observedTimestamps.length === 2 && observedTimestamps.every(timestamp =>
      BigInt(completedAt) - timestamp * 1000n <= BigInt(policy.maxBlockAgeMs))
    return { ...base, checkedAt: completedAt, status: current ? 'verified-observation' : 'mismatch',
      reason: current ? 'reviewed-pinned-block-observation-only' : 'identity-code-topology-or-freshness-mismatch', blockHash: policy.pinnedBlock.hash }
  } catch { return base }
}
