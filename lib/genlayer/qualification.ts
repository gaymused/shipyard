/** Local trusted observations only. Imported declarations are not evidence. */
export interface QualificationIdentity {
  sourceDigest: string
  packageDigest: string | null
  runner: string
  sdk: string
  runtime: string
  chainId: number
  genesisHash: string
  consensusAddress: string
  environmentId: string
  action: string
  scenario: string
}
export interface QualificationEvidence extends QualificationIdentity {
  observedAt: string
  expiresAt: string
  observationId: string
  invalidatedAt?: string
}
export type QualificationDecision = { status: 'current' | 'historical'; reason: string }

export function qualificationDecision(
  evidence: QualificationEvidence | undefined,
  target: QualificationIdentity,
  now = Date.now()
): QualificationDecision {
  const historical = (reason: string): QualificationDecision => ({ status: 'historical', reason })
  if (!evidence) return historical('No environment-bound observation recorded.')
  if (typeof evidence !== 'object' || !target || typeof target !== 'object')
    return historical('Malformed observation identity.')
  for (const identity of [evidence, target]) {
    for (const field of ['sourceDigest', 'runner', 'sdk', 'runtime', 'genesisHash',
      'consensusAddress', 'environmentId', 'action', 'scenario'] as const) {
      if (typeof identity[field] !== 'string' || !identity[field].trim())
        return historical(`Missing ${field}.`)
    }
  }
  if (evidence.invalidatedAt !== undefined) return historical('Observation invalidated.')
  const digest = /^0x[0-9a-f]{64}$/i
  if (!digest.test(evidence.sourceDigest) || !digest.test(evidence.genesisHash) ||
      (evidence.packageDigest !== null && !digest.test(evidence.packageDigest)) ||
      !/^0x[0-9a-f]{40}$/i.test(evidence.consensusAddress) ||
      !Number.isSafeInteger(evidence.chainId) || evidence.chainId < 1 ||
      typeof evidence.observationId !== 'string' || !evidence.observationId.trim() ||
      /^0x0+$/i.test(evidence.sourceDigest) || /^0x0+$/i.test(evidence.genesisHash) ||
      /^0x0+$/i.test(evidence.consensusAddress) ||
      (typeof evidence.packageDigest === 'string' && /^0x0+$/i.test(evidence.packageDigest)))
    return historical('Incomplete observation identity.')
  for (const field of ['sourceDigest', 'packageDigest', 'runner', 'sdk', 'runtime', 'chainId',
    'genesisHash', 'consensusAddress', 'environmentId', 'action', 'scenario'] as const) {
    if (evidence[field] !== target[field] ||
        (typeof evidence[field] === 'string' && !evidence[field].trim()))
      return historical(`Observation does not match ${field}.`)
  }
  if (typeof evidence.observedAt !== 'string' || typeof evidence.expiresAt !== 'string')
    return historical('Invalid observation timing.')
  const observed = Date.parse(evidence.observedAt), expires = Date.parse(evidence.expiresAt)
  if (!Number.isFinite(now) || !Number.isFinite(observed) || !Number.isFinite(expires) ||
      observed > now || expires <= observed || expires <= now)
    return historical('Observation is expired or has invalid timing.')
  return { status: 'current', reason: 'Exact environment and scenario observation is within its validity window.' }
}
