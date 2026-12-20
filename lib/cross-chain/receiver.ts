import { isAddress, keccak256, toHex } from 'viem'

/** Internal normalized envelope, not a transport wire encoding or signature scheme. */
export interface MessageEnvelope {
  version: 1
  sourceChain: string
  sourceDeployment: string
  sourceContract: string
  destinationChain: string
  destinationDeployment: string
  destinationContract: string
  nonce: string
  payloadHash: string
  expiresAt: number
}
export interface ReceiverPolicy {
  id: string
  version: string
  enabled: boolean
  sourceChain: string
  sourceDeployment: string
  sourceContract: string
  destinationChain: string
  destinationDeployment: string
  destinationContract: string
  maxPayloadBytes: number
  maxLifetimeMs: number
}
export interface InboxRecord {
  replayKey: string
  digest: string
  policyId: string
  policyVersion: string
  message: Readonly<MessageEnvelope>
  payloadHex: string
  authenticatedBy: string
  admittedAt: number
}
export interface DurableInbox {
  /** Atomically insert iff replayKey is absent. Return conflict for another digest.
   * Commit the complete immutable record and replay key together. Never expire a
   * replay key while the transport can redeliver it. No process-local fallback. */
  admit(record: InboxRecord): Promise<'accepted' | 'duplicate' | 'conflict' | 'disabled'>
}
export interface AuthenticatedMessage {
  message: MessageEnvelope
  payload: Uint8Array
  authenticatedBy: string
}
export type ReceiveResult = { status: 'accepted' | 'duplicate' | 'rejected' | 'unknown'; reason: string }
const hash = (value: unknown) => typeof value === 'string' && /^0x[0-9a-f]{64}$/i.test(value) && !/^0x0+$/i.test(value)
const label = (value: unknown) => typeof value === 'string' && /^[a-zA-Z0-9:._-]{1,256}$/.test(value)
const address = (value: unknown): value is string => typeof value === 'string' && isAddress(value) && !/^0x0{40}$/i.test(value)
// Internal chain identity includes genesis, independent of consensus deployment.
const testChain = (value: unknown) => {
  if (typeof value !== 'string') return false
  const match = /^eip155:([1-9][0-9]*):(0x[0-9a-f]{64})$/.exec(value)
  return Boolean(match && [4221, 61999, 61997, 61127, 11155111, 84532, 421614, 97].includes(Number(match[1])) && hash(match[2]))
}
const keys = ['sourceChain', 'sourceDeployment', 'sourceContract', 'destinationChain', 'destinationDeployment', 'destinationContract'] as const

/** Authenticate and decode through a trusted, protocol-specific adapter. This
 * receiver only admits a bounded inbox record. It never performs arbitrary calls,
 * transfers, callbacks or retries, and does not claim destination settlement. */
export async function receiveMessage(
  raw: unknown,
  dependencies: {
    policy: ReceiverPolicy | undefined
    authenticate: (raw: unknown) => Promise<AuthenticatedMessage | null>
    inbox: DurableInbox
    now: () => number
    // Re-read emergency state immediately before durable admission.
    permitted: (policyId: string, policyVersion: string) => Promise<boolean>
  }
): Promise<ReceiveResult> {
  const reject = (reason: string): ReceiveResult => ({ status: 'rejected', reason })
  try {
    const configured = dependencies.policy
    if (!configured || configured.enabled !== true) return reject('receiver-unavailable')
    const policy = { ...configured }
    if (!label(policy.id) || !label(policy.version) ||
      !Number.isSafeInteger(policy.maxPayloadBytes) || policy.maxPayloadBytes < 1 || policy.maxPayloadBytes > 65536 ||
      !Number.isSafeInteger(policy.maxLifetimeMs) || policy.maxLifetimeMs < 1 || policy.maxLifetimeMs > 86400000 ||
      !testChain(policy.sourceChain) || !testChain(policy.destinationChain) ||
      !keys.every(key => key.endsWith('Contract') ? address(policy[key]) : label(policy[key])))
      return reject('invalid-policy')
    // The adapter must verify actual transport sender, source consensus endpoint,
    // destination and exact payload using its real encoding/proof rules.
    const authenticated = await dependencies.authenticate(raw)
    if (!authenticated) return reject('unauthenticated-message')
    // Preserve the validated authority across asynchronous emergency checks.
    const authenticatedBy = authenticated.authenticatedBy
    const input = authenticated.message
    const message: MessageEnvelope = {
      version: input.version, sourceChain: input.sourceChain, sourceDeployment: input.sourceDeployment,
      sourceContract: input.sourceContract, destinationChain: input.destinationChain,
      destinationDeployment: input.destinationDeployment, destinationContract: input.destinationContract,
      nonce: input.nonce, payloadHash: input.payloadHash, expiresAt: input.expiresAt
    }
    const payload = authenticated.payload instanceof Uint8Array && authenticated.payload.length <= policy.maxPayloadBytes
      ? authenticated.payload.slice() : null
    if (message.version !== 1 || !label(authenticatedBy) || !payload ||
      payload.length > policy.maxPayloadBytes || !hash(message.payloadHash) ||
      keccak256(payload).toLowerCase() !== message.payloadHash.toLowerCase() ||
      typeof message.nonce !== 'string' || !/^(0|[1-9][0-9]{0,77})$/.test(message.nonce) ||
      BigInt(message.nonce) >= 2n ** 256n) return reject('invalid-message')
    for (const key of keys) {
      if (key.endsWith('Contract')) {
        if (!address(message[key]) || message[key].toLowerCase() !== policy[key].toLowerCase())
          return reject('endpoint-mismatch')
        message[key] = message[key].toLowerCase()
      } else if (!label(message[key]) || message[key] !== policy[key]) return reject('endpoint-mismatch')
    }
    const now = dependencies.now()
    if (!Number.isSafeInteger(now) || now < 0 || !Number.isSafeInteger(message.expiresAt) ||
      message.expiresAt <= now || message.expiresAt - now > policy.maxLifetimeMs)
      return reject('expired-or-unbounded-message')
    if (await dependencies.permitted(policy.id, policy.version) !== true) return reject('receiver-disabled')
    const admissionTime = dependencies.now()
    if (!Number.isSafeInteger(admissionTime) || admissionTime < now || admissionTime >= message.expiresAt)
      return reject('expired-message')
    // Key excludes payload and policy version: neither may make a consumed nonce reusable.
    const replayKey = keccak256(toHex(JSON.stringify([...keys.map(key => message[key]), message.nonce])))
    const digest = keccak256(toHex(JSON.stringify([message.version, ...keys.map(key => message[key]),
      message.nonce, message.payloadHash.toLowerCase(), message.expiresAt])))
    const record: InboxRecord = { replayKey, digest, policyId: policy.id, policyVersion: policy.version,
      message: Object.freeze(message), payloadHex: toHex(payload), authenticatedBy, admittedAt: admissionTime }
    const outcome = await dependencies.inbox.admit(record)
    if (outcome === 'accepted' || outcome === 'duplicate') return { status: outcome, reason: 'authenticated-inbox-record-only' }
    return reject(outcome === 'conflict' ? 'nonce-conflict' : outcome === 'disabled' ? 'receiver-disabled' : 'invalid-store-result')
  } catch {
    // Storage may have committed before a timeout. Do not claim failure or retry execution.
    return { status: 'unknown', reason: 'authentication-or-storage-unavailable' }
  }
}

// No transport endpoint, deployment or receiver is qualified by this groundwork.
export const QUALIFIED_RECEIVERS: readonly ReceiverPolicy[] = Object.freeze([])
