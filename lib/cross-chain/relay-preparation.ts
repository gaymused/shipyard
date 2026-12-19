import { hexToBytes, type Hex } from 'viem'
import { canInitiateOperation, type EmergencyPolicy } from '@/lib/guardian/policy'
import { inspectFoundationEnvelope } from './foundation-envelope'
import { decodeDemonstrationPayload } from './templates'

export interface RelayPreparationManifest {
  id: string
  version: string
  sourceChain: { chainId: number; genesisHash: Hex }
  destinationChain: { chainId: number; genesisHash: Hex }
  sourceDeployment: string
  destinationDeployment: string
  /** Exact independently reviewed observer identities from the private manifest. */
  sourceProviders: readonly [string, string]
  sourceEid: number
  sourceSender: Hex
  target: Hex
  expiresAt: number
}
export interface RelaySourceWitness {
  /** Operator-reviewed independent source; a different label is not proof. */
  providerId: string
  sourceDeployment: string
  chainId: number
  genesisHash: Hex
  transactionHash: Hex
  blockNumber: bigint
  blockHash: Hex
  finalizedHeight: bigint
  canonical: boolean
  finalized: boolean
  observedAt: number
  encoded: Hex
}
const hash = (x: unknown) => typeof x === 'string' && /^0x[0-9a-f]{64}$/i.test(x) && !/^0x0+$/i.test(x)
const label = (x: unknown) => typeof x === 'string' && /^[a-zA-Z0-9:._-]{1,128}$/.test(x)
const evmAddress = (word: Hex) => {
  if (!/^0x0{24}[0-9a-f]{40}$/i.test(word) || /^0x0+$/i.test(word)) throw Error('Only bounded EVM test endpoints are supported.')
  return `0x${word.slice(-40)}`
}

/** Local-only candidate guard, not an operational relay or consensus proof.
 * Trusted readers must verify source receipt, origin and finality before creating
 * witnesses. No wire nonce/expiry is invented and no downstream call is made. */
export function prepareLocalFoundationRelay(input: {
  manifest: RelayPreparationManifest
  witnesses: readonly RelaySourceWitness[]
  emergency: EmergencyPolicy
  now: number
}) {
  const { manifest: m, witnesses, emergency, now } = structuredClone(input)
  if (!Number.isSafeInteger(now) || now < 0 || !Number.isSafeInteger(m.expiresAt) || m.expiresAt <= now ||
      m.expiresAt - now > 300000 || ![m.id, m.version, m.sourceDeployment, m.destinationDeployment].every(label) ||
      !hash(m.sourceChain.genesisHash) || !hash(m.destinationChain.genesisHash) ||
      m.sourceChain.chainId === m.destinationChain.chainId ||
      !Number.isSafeInteger(m.sourceEid) || m.sourceEid < 1 || m.sourceEid > 4294967295 ||
      !Array.isArray(m.sourceProviders) || m.sourceProviders.length !== 2 || !m.sourceProviders.every(label) ||
      m.sourceProviders[0] === m.sourceProviders[1] ||
      !Array.isArray(witnesses) || witnesses.length !== 2 ||
      !witnesses.every(w => label(w.providerId) && m.sourceProviders.includes(w.providerId)) || witnesses[0].providerId === witnesses[1].providerId)
    throw Error('Invalid local relay preparation.')
  const source = evmAddress(m.sourceSender), destination = evmAddress(m.target)
  if (!canInitiateOperation({ kind: 'new-message', routeId: m.id,
    chainIds: [m.sourceChain.chainId, m.destinationChain.chainId],
    contracts: [{ chainId: m.sourceChain.chainId, address: source },
      { chainId: m.destinationChain.chainId, address: destination }] }, emergency))
    throw Error('Local message preparation unavailable.')
  for (const w of witnesses) {
    if (w.sourceDeployment !== m.sourceDeployment || w.chainId !== m.sourceChain.chainId ||
        w.genesisHash.toLowerCase() !== m.sourceChain.genesisHash.toLowerCase() ||
        !hash(w.transactionHash) || !hash(w.blockHash) || typeof w.blockNumber !== 'bigint' || w.blockNumber < 1n ||
        typeof w.finalizedHeight !== 'bigint' || w.finalizedHeight < w.blockNumber ||
        w.canonical !== true || w.finalized !== true || !Number.isSafeInteger(w.observedAt) ||
        w.observedAt > now || now - w.observedAt > 60000)
      throw Error('Fresh canonical finalized source witnesses required.')
  }
  const [a, b] = witnesses
  if (a.transactionHash.toLowerCase() !== b.transactionHash.toLowerCase() || a.blockHash.toLowerCase() !== b.blockHash.toLowerCase() ||
      a.blockNumber !== b.blockNumber || a.encoded.toLowerCase() !== b.encoded.toLowerCase())
    throw Error('Source witnesses disagree.')
  const envelope = inspectFoundationEnvelope(a.encoded)
  if (envelope.sourceEid !== m.sourceEid || envelope.sourceSender.toLowerCase() !== m.sourceSender.toLowerCase() ||
      envelope.target.toLowerCase() !== m.target.toLowerCase()) throw Error('Relay endpoint mismatch.')
  const payload = decodeDemonstrationPayload(hexToBytes(envelope.payload))
  return { scope: 'local-nonfinancial-relay-preparation-only' as const, executionEnabled: false as const,
    authorizationToSend: false as const, manifest: m, envelope, payload,
    sourceReference: { transactionHash: a.transactionHash, blockHash: a.blockHash, blockNumber: a.blockNumber },
    providerIds: witnesses.map(w => w.providerId) }
}
