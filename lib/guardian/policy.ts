import { isAddress, keccak256 } from 'viem'

export const GUARDIAN_POLICY_VERSION = '1.2.0'
export type ChainIdentity = { chainId: number; genesisHash: string }
export type UnsignedTransaction = { chainId: number; from: string; to: string; data: string; value: string }
export type RouteEvidence = {
  id: string
  target: string
  routeId: string
  routeVersion: string
  observedAt: number
  expiresAt: number
  source: ChainIdentity
  destination: ChainIdentity
  sourceBlockHash: string
  targetRuntimeHash: string
  implementationHash: string | null
  upgradeAuthority: string
  /** Digest of authority controls observed by the independently qualified verifier. */
  authorityConfigurationHash?: string
  independentReview: string
}
export type RoutePolicy = {
  id: string
  version: string
  enabled: boolean
  providerId?: string
  source: ChainIdentity
  destination: ChainIdentity
  target: string
  runtimeHash: string
  implementationHash: string | null
  upgradeAuthority: string
  /** Digest of the reviewed validator, ownership, upgrade, and emergency configuration. */
  authorityConfigurationHash?: string
  selectors: string[]
  maxValue: string
  maxFee: string
}
export type ReviewedQuote = {
  id: string
  evidenceId: string
  routeId: string
  routeVersion: string
  account: string
  recipient: string
  amount: string
  minimumOutput: string
  fee: string
  value: string
  expiresAt: number
  // Digest of independently constructed and decoded calldata, not provider text.
  calldataHash: string
}
export type EmergencyPolicy = {
  disableAll: boolean
  disabledRoutes: readonly string[]
  disabledChains: readonly number[]
  disabledProviders?: readonly string[]
  disabledContracts?: readonly { chainId: number; address: string }[]
  disableManagedClaims?: boolean
  disableNewMessages?: boolean
}
export type GuardianDecision = {
  allowed: boolean
  policyVersion: string
  checkedAt: number
  reasons: string[]
  warnings: string[]
  evidenceIds: string[]
}

const hash = (value: unknown): value is `0x${string}` =>
  typeof value === 'string' && /^0x[0-9a-f]{64}$/i.test(value) && !/^0x0{64}$/i.test(value)
const quantity = (value: unknown): bigint | null => {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,77})$/.test(value)) return null
  const amount = BigInt(value)
  return amount < 2n ** 256n ? amount : null
}
const sameChain = (a: ChainIdentity, b: ChainIdentity) =>
  Number.isSafeInteger(a.chainId) && a.chainId > 0 && a.chainId === b.chainId &&
  hash(a.genesisHash) && hash(b.genesisHash) && a.genesisHash.toLowerCase() === b.genesisHash.toLowerCase()

/** Fixed positive testnet set. A route claiming testnet status cannot authorize Mainnet. */
const permittedTestChainIds = new Set([4221, 61999, 61997, 61127, 11155111, 84532, 421614, 97])

function validEmergencyPolicy(emergency: EmergencyPolicy) {
  return Boolean(emergency && typeof emergency.disableAll === 'boolean' && Array.isArray(emergency.disabledRoutes) &&
    Array.isArray(emergency.disabledChains) && emergency.disabledRoutes.every(value => typeof value === 'string' && value.trim()) &&
    emergency.disabledChains.every(value => Number.isSafeInteger(value) && value > 0) &&
    (emergency.disabledProviders === undefined || (Array.isArray(emergency.disabledProviders) &&
      emergency.disabledProviders.every(value => typeof value === 'string' && value.trim()))) &&
    (emergency.disabledContracts === undefined || (Array.isArray(emergency.disabledContracts) &&
      emergency.disabledContracts.every(value => value && Number.isSafeInteger(value.chainId) && value.chainId > 0 &&
        typeof value.address === 'string' && isAddress(value.address)))) &&
    (emergency.disableManagedClaims === undefined || typeof emergency.disableManagedClaims === 'boolean') &&
    (emergency.disableNewMessages === undefined || typeof emergency.disableNewMessages === 'boolean'))
}

export type EmergencyOperation = {
  kind: 'transaction' | 'managed-claim' | 'new-message'
  chainIds: readonly number[]
  routeId?: string
  providerId?: string
  contracts: readonly { chainId: number; address: string }[]
}

/** Initiation check only. This never authorizes signing or disables read-only recovery.
 * Managed claims and new messages require an explicit scoped policy even with legacy configuration.
 * Callers supply trusted configuration, then recheck immediately before initiating work. */
export function canInitiateOperation(operation: EmergencyOperation, emergency: EmergencyPolicy): boolean {
  try {
    if (!validEmergencyPolicy(emergency) || emergency.disableAll ||
        !['transaction', 'managed-claim', 'new-message'].includes(operation.kind) ||
        !Array.isArray(operation.chainIds) || operation.chainIds.length === 0 ||
        !operation.chainIds.every(id => Number.isSafeInteger(id) && id > 0 && permittedTestChainIds.has(id)) ||
        !Array.isArray(operation.contracts) || !operation.contracts.every(contract => contract &&
          operation.chainIds.includes(contract.chainId) && typeof contract.address === 'string' && isAddress(contract.address))) return false
    if (operation.kind === 'managed-claim' && emergency.disableManagedClaims !== false) return false
    if (operation.kind === 'new-message' && emergency.disableNewMessages !== false) return false
    if (operation.chainIds.some(id => emergency.disabledChains.includes(id))) return false
    if (emergency.disabledRoutes.length && (!operation.routeId || emergency.disabledRoutes.includes(operation.routeId))) return false
    if (emergency.disabledProviders?.length && (!operation.providerId || emergency.disabledProviders.includes(operation.providerId))) return false
    if (emergency.disabledContracts?.length && (operation.contracts.length === 0 || operation.contracts.some(contract =>
      emergency.disabledContracts!.some(blocked => blocked.chainId === contract.chainId &&
        blocked.address.toLowerCase() === contract.address.toLowerCase())))) return false
    return true
  } catch { return false }
}

function emergencyBlocksRoute(route: RoutePolicy, emergency: EmergencyPolicy) {
  return !canInitiateOperation({ kind: 'transaction', routeId: route.id, providerId: route.providerId,
    chainIds: [route.source.chainId, route.destination.chainId],
    contracts: [{ chainId: route.source.chainId, address: route.target }] }, emergency)
}

function permittedRouteChains(route: RoutePolicy) {
  return permittedTestChainIds.has(route.source.chainId) && permittedTestChainIds.has(route.destination.chainId)
}

function validRouteChains(route: RoutePolicy) {
  return sameChain(route.source, route.source) && sameChain(route.destination, route.destination)
}

function requiresAuthorityConfiguration(route: RoutePolicy) {
  return route.providerId?.toLowerCase() === 'hyperlane' || route.authorityConfigurationHash !== undefined
}

/** Check eligibility before sharing a quote request with a configured provider. */
export function canRequestRouteQuote(route: RoutePolicy, emergency: EmergencyPolicy) {
  return route.enabled === true && validEmergencyPolicy(emergency) && permittedRouteChains(route) &&
    validRouteChains(route) && !emergencyBlocksRoute(route, emergency) &&
    (!requiresAuthorityConfiguration(route) || hash(route.authorityConfigurationHash))
}

function checkDeploymentEvidence(route: RoutePolicy, evidence: RouteEvidence, now: number, deny: (reason: string) => void) {
  if (evidence.routeId !== route.id || evidence.routeVersion !== route.version) deny('evidence-route-mismatch')
  if (typeof evidence.target !== 'string' || !isAddress(evidence.target) ||
      evidence.target.toLowerCase() !== route.target.toLowerCase()) deny('evidence-target-mismatch')
  if (![evidence.id, evidence.independentReview, evidence.upgradeAuthority].every(value =>
    typeof value === 'string' && value.trim())) deny('unreviewed-deployment')
  if (!Number.isSafeInteger(evidence.observedAt) || !Number.isSafeInteger(evidence.expiresAt) ||
      evidence.observedAt < 0 || evidence.observedAt > now || evidence.expiresAt <= now || evidence.expiresAt <= evidence.observedAt ||
      evidence.expiresAt - evidence.observedAt > 24 * 60 * 60_000) deny('stale-evidence')
  if (!sameChain(route.source, evidence.source) || !sameChain(route.destination, evidence.destination)) deny('deployment-chain-mismatch')
  if (!hash(evidence.sourceBlockHash) || !hash(route.runtimeHash) || !hash(evidence.targetRuntimeHash) ||
      route.runtimeHash.toLowerCase() !== evidence.targetRuntimeHash.toLowerCase()) deny('runtime-mismatch')
  if (route.implementationHash !== evidence.implementationHash ||
      (route.implementationHash !== null && !hash(route.implementationHash)) ||
      route.upgradeAuthority !== evidence.upgradeAuthority) deny('implementation-or-authority-changed')
  if ((requiresAuthorityConfiguration(route) || evidence.authorityConfigurationHash !== undefined) &&
      (!hash(route.authorityConfigurationHash) || !hash(evidence.authorityConfigurationHash) ||
       route.authorityConfigurationHash.toLowerCase() !== evidence.authorityConfigurationHash.toLowerCase()))
    deny('authority-configuration-unverified-or-changed')
}

/** Local trust checks that must pass before sharing private intent with a provider. */
export function canRequestQuoteWithEvidence(route: RoutePolicy, evidence: RouteEvidence | undefined, emergency: EmergencyPolicy, now: number) {
  try {
    if (!evidence || !Number.isSafeInteger(now) || now < 0 || !canRequestRouteQuote(route, emergency)) return false
    let valid = true
    checkDeploymentEvidence(route, evidence, now, () => { valid = false })
    return valid
  } catch { return false }
}

/** Validate unsigned work only. This subsystem never holds keys or invokes a wallet.
 * Policy and independently decoded quote come from trusted application configuration,
 * not arbitrary provider/client JSON. Every operation must revalidate before signing. */
type EvaluationInput = {
  route: RoutePolicy | undefined
  evidence: RouteEvidence | undefined
  quote: ReviewedQuote
  transaction: UnsignedTransaction
  expectedAccount: string
  expectedRecipient: string
  expectedAmount: string
  emergency: EmergencyPolicy
  now?: number
}

export function evaluateTransaction(input: EvaluationInput): GuardianDecision {
  try {
    return evaluateCheckedTransaction(input)
  } catch {
    return { allowed: false, policyVersion: GUARDIAN_POLICY_VERSION, checkedAt: Date.now(),
      reasons: ['malformed-policy-input'], warnings: [], evidenceIds: [] }
  }
}

function evaluateCheckedTransaction(input: EvaluationInput): GuardianDecision {
  const now = input.now ?? Date.now()
  const decision: GuardianDecision = {
    allowed: false, policyVersion: GUARDIAN_POLICY_VERSION, checkedAt: now,
    reasons: [], warnings: ['Interface validation does not replace protocol security or destination settlement.'], evidenceIds: []
  }
  const deny = (reason: string) => { decision.reasons.push(reason) }
  const { route, evidence, quote, transaction: tx, emergency } = input
  if (!validEmergencyPolicy(emergency)) {
    deny('invalid-emergency-policy'); return decision
  }
  if (!Number.isSafeInteger(now) || now < 0) deny('invalid-clock')
  if (!route || route.enabled !== true) { deny('route-unavailable'); return decision }
  if (emergencyBlocksRoute(route, emergency)) deny('emergency-disabled')
  if (!permittedRouteChains(route)) deny('execution-network-prohibited')
  if (!validRouteChains(route)) deny('invalid-chain-identity')
  if (!route.id || !route.version || quote.routeId !== route.id || quote.routeVersion !== route.version) deny('route-changed')
  if (typeof quote.id !== 'string' || !quote.id.trim()) deny('missing-quote-identity')
  if (!Number.isSafeInteger(quote.expiresAt) || quote.expiresAt <= now || quote.expiresAt > now + 5 * 60_000) deny('quote-expired-or-unbounded')
  const amounts = [quote.amount, quote.minimumOutput, quote.fee, quote.value, route.maxFee, route.maxValue, input.expectedAmount].map(quantity)
  if (amounts.some(value => value === null)) deny('invalid-amount')
  else {
    const [amount, minimum, fee, value, maxFee, maxValue, expected] = amounts as bigint[]
    if (amount === 0n || minimum === 0n || amount !== expected) deny('amount-mismatch')
    if (fee > maxFee || value > maxValue) deny('fee-or-value-bound')
  }
  if (![quote.account, quote.recipient, tx.from, tx.to, input.expectedAccount, input.expectedRecipient, route.target].every(value =>
    typeof value === 'string' && isAddress(value) && !/^0x0{40}$/i.test(value))) deny('invalid-address')
  else if (quote.account.toLowerCase() !== input.expectedAccount.toLowerCase() ||
    tx.from.toLowerCase() !== input.expectedAccount.toLowerCase() ||
    quote.recipient.toLowerCase() !== input.expectedRecipient.toLowerCase() ||
    tx.to.toLowerCase() !== route.target.toLowerCase()) deny('account-recipient-or-target-mismatch')
  if (tx.chainId !== route.source.chainId || tx.value !== quote.value) deny('transaction-binding-mismatch')
  if (typeof tx.data !== 'string' || !/^0x(?:[0-9a-f]{2}){4,65536}$/i.test(tx.data) ||
      !route.selectors.some(selector => /^0x[0-9a-f]{8}$/i.test(selector) && selector.toLowerCase() === tx.data.slice(0, 10).toLowerCase()))
    deny('selector-or-calldata-prohibited')
  else if (!hash(quote.calldataHash) || keccak256(tx.data as `0x${string}`).toLowerCase() !== quote.calldataHash.toLowerCase())
    deny('calldata-changed')
  if (!evidence) deny('missing-evidence')
  else {
    checkDeploymentEvidence(route, evidence, now, deny)
    if (typeof quote.evidenceId !== 'string' || quote.evidenceId !== evidence.id) deny('quote-evidence-changed')
    decision.evidenceIds.push(evidence.id)
  }
  decision.allowed = decision.reasons.length === 0
  return decision
}

/** No bridge or cross-chain route is qualified by an SDK preset or a public URL. */
export const QUALIFIED_EXECUTION_ROUTES: readonly RoutePolicy[] = Object.freeze([])
