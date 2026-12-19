import { NETWORKS } from './networks'

export type FullNodeDeployment = 'testnet-clarke' | 'testnet-bradbury'

/** Trusted local observations only. The process supervisor verifies the signed
 * package, hashes the installed immutable tree and manifest, and reads current
 * deployment and sync evidence before constructing either identity. */
export interface FullNodeIdentity {
  deployment: FullNodeDeployment
  chainId: number
  genesisHash: string
  addressManager: string
  sdk: string
  version: string
  packageDigest: string
  installationDigest: string
  configurationDigest: string
  manifestDigest: string
  runtimeDigest: string
  consensusFingerprint: string
  rpcOrigin: string
}
export interface FullNodeQualification extends FullNodeIdentity {
  reviewId: string
  observedAt: number
  expiresAt: number
  finalizedHeight: string
  finalizedHash: string
  invalidatedAt?: number
}
export interface FullNodeObservation extends FullNodeIdentity {
  checkedAt: number
  blocksBehind: number
  finalizedHeight: string
  finalizedHash: string
  deploymentVerified: boolean
  packageVerified: boolean
  exactFinalizedReadVerified: boolean
  /** Canonical independently observed hash at the reviewed finalized height. */
  reviewedFinalizedHash: string
  /** Canonical independently observed hash at the last persisted finalized height. */
  priorFinalizedHash: string
}
export interface FullNodeFinalityReference {
  reviewId: string
  deployment: FullNodeDeployment
  consensusFingerprint: string
  finalizedHeight: string
  finalizedHash: string
}

const digest = (value: unknown) => typeof value === 'string' && /^0x[0-9a-f]{64}$/.test(value) && !/^0x0+$/.test(value)
const height = (value: unknown) => typeof value === 'string' && /^0x[1-9a-f][0-9a-f]{0,15}$/.test(value)
const fields = ['deployment', 'chainId', 'genesisHash', 'addressManager', 'sdk', 'version', 'packageDigest',
  'installationDigest', 'configurationDigest', 'manifestDigest', 'runtimeDigest', 'consensusFingerprint', 'rpcOrigin'] as const
const localOrigin = { 'testnet-clarke': 'http://127.0.0.1:19151', 'testnet-bradbury': 'http://127.0.0.1:29151' } as const

function validIdentity(identity: FullNodeIdentity) {
  if (!identity || !Object.hasOwn(localOrigin, identity.deployment)) return false
  const network = NETWORKS[identity.deployment]
  return identity.chainId === network.chainId && identity.genesisHash === network.genesisHash &&
    identity.addressManager === network.addressManager?.toLowerCase() && identity.sdk === '2.2.0' &&
    identity.version === 'v0.6.1' && identity.rpcOrigin === localOrigin[identity.deployment] &&
    [identity.packageDigest, identity.installationDigest, identity.configurationDigest,
      identity.manifestDigest, identity.runtimeDigest, identity.consensusFingerprint].every(digest)
}

/** A restart may reuse a reviewed immutable installation identity. The live
 * observation must be renewed independently for every readiness decision. This
 * function cannot authorize execution or trust a caller supplied RPC endpoint.
 * The supervisor supplies its durable last-seen reference (initially the reviewed
 * anchor) and atomically persists the returned reference before reporting readiness. */
export function fullNodeQualificationDecision(evidence: FullNodeQualification | undefined,
  current: FullNodeObservation, now: number, prior: FullNodeFinalityReference | undefined) {
  const unavailable = { qualified: false as const, executionEnabled: false as const }
  try {
    if (!evidence || !validIdentity(evidence) || !validIdentity(current) ||
        fields.some(field => evidence[field] !== current[field]) || !Number.isSafeInteger(now) || now < 0 ||
        typeof evidence.reviewId !== 'string' || !evidence.reviewId.trim() || evidence.invalidatedAt !== undefined ||
        !Number.isSafeInteger(evidence.observedAt) || evidence.observedAt < 0 || evidence.observedAt > now ||
        !Number.isSafeInteger(evidence.expiresAt) || evidence.expiresAt <= now ||
        evidence.expiresAt - evidence.observedAt > 86400000 ||
        !Number.isSafeInteger(current.checkedAt) || current.checkedAt < 0 || current.checkedAt > now ||
        now - current.checkedAt > 60000 || current.checkedAt < evidence.observedAt ||
        current.blocksBehind !== 0 || current.packageVerified !== true || current.deploymentVerified !== true ||
        current.exactFinalizedReadVerified !== true || !height(evidence.finalizedHeight) || !digest(evidence.finalizedHash) ||
        !height(current.finalizedHeight) || !digest(current.finalizedHash) ||
        !prior || prior.reviewId !== evidence.reviewId || prior.deployment !== evidence.deployment ||
        prior.consensusFingerprint !== evidence.consensusFingerprint || !height(prior.finalizedHeight) || !digest(prior.finalizedHash) ||
        current.reviewedFinalizedHash !== evidence.finalizedHash || current.priorFinalizedHash !== prior.finalizedHash ||
        BigInt(prior.finalizedHeight) < BigInt(evidence.finalizedHeight) || BigInt(current.finalizedHeight) < BigInt(prior.finalizedHeight) ||
        (prior.finalizedHeight === evidence.finalizedHeight && prior.finalizedHash !== evidence.finalizedHash) ||
        (current.finalizedHeight === prior.finalizedHeight && current.finalizedHash !== prior.finalizedHash)) return unavailable
    return { qualified: true as const, executionEnabled: false as const, nextFinality: { reviewId: evidence.reviewId,
      deployment: evidence.deployment, consensusFingerprint: evidence.consensusFingerprint,
      finalizedHeight: current.finalizedHeight, finalizedHash: current.finalizedHash } }
  } catch { return unavailable }
}
