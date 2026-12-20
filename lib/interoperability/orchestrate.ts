import { canRequestQuoteWithEvidence, evaluateTransaction, type ChainIdentity, type EmergencyPolicy, type ReviewedQuote,
  type RouteEvidence, type RoutePolicy, type UnsignedTransaction } from '@/lib/guardian/policy'
import { isAddress, zeroAddress } from 'viem'

export interface RouteRequest {
  id: string
  source: ChainIdentity
  destination: ChainIdentity
  sourceAsset: string
  destinationAsset: string
  account: string
  recipient: string
  amount: string
  minimumOutput: string
}
export interface AdapterProposal {
  request: RouteRequest
  quote: ReviewedQuote
  transaction: UnsignedTransaction
  /** Independently verified chain+asset fee identity. Ranking checks its shape
   * and equality across proposals. The qualified adapter must bind it to its trusted
   * configuration before returning a proposal. Provider JSON is not evidence. */
  feeUnit: string
  deliverySeconds?: number
}
export interface VerifiedAdapter {
  id: string
  route: RoutePolicy
  evidence: RouteEvidence
  /** Trusted protocol integration must independently decode calldata/asset/value,
   * bind recipient/output and verify actual quote. Provider JSON is untrusted.
   * No signing method exists on this interface. */
  propose(request: Readonly<RouteRequest>, signal: AbortSignal): Promise<unknown>
  verify(raw: unknown, request: Readonly<RouteRequest>): Promise<AdapterProposal | null>
}
export interface RankedProposal { providerId: string; proposal: AdapterProposal }
type Candidate = RankedProposal & { route: RoutePolicy; evidence: RouteEvidence; configDigest: string }
const feeIdentity = (value: unknown) => typeof value === 'string' &&
  /^eip155:[1-9][0-9]*:0x[0-9a-f]{64}:(native|0x[0-9a-f]{40})$/.test(value)
async function boundedPolicy(read: () => Promise<EmergencyPolicy>): Promise<EmergencyPolicy> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([read(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Policy unavailable.')), 1000)
    })])
  } finally { if (timer !== undefined) clearTimeout(timer) }
}
const integer = (value: unknown): value is string => typeof value === 'string' && /^(0|[1-9][0-9]{0,77})$/.test(value) && BigInt(value) < 2n ** 256n
const sameRequest = (a: RouteRequest, b: RouteRequest) => a.id === b.id &&
  a.source.chainId === b.source.chainId && a.source.genesisHash === b.source.genesisHash &&
  a.destination.chainId === b.destination.chainId && a.destination.genesisHash === b.destination.genesisHash &&
  ['sourceAsset', 'destinationAsset', 'account', 'recipient', 'amount', 'minimumOutput'].every(key =>
    a[key as keyof RouteRequest] === b[key as keyof RouteRequest])

/** Adapter groundwork only; no configured providers or live executable routes. */
type OrchestrationInput = {
  request: RouteRequest
  adapters: readonly VerifiedAdapter[]
  mode: 'security-first' | 'lowest-cost' | 'fastest'
  emergency: () => Promise<EmergencyPolicy>
  now: () => number
}
type OrchestrationResult = { proposals: RankedProposal[]; ranking: 'stable' | 'comparable'; unavailableProviders: string[] }
export async function orchestrateRoutes(input: OrchestrationInput): Promise<OrchestrationResult> {
  try { return await orchestrateChecked(input) }
  catch { return { proposals: [], ranking: 'stable', unavailableProviders: [] } }
}
async function orchestrateChecked(input: OrchestrationInput): Promise<OrchestrationResult> {
  const { id, source, destination, sourceAsset, destinationAsset, account, recipient, amount, minimumOutput } = input.request
  const request: RouteRequest = {
    id, source: { chainId: source.chainId, genesisHash: source.genesisHash },
    destination: { chainId: destination.chainId, genesisHash: destination.genesisHash },
    sourceAsset, destinationAsset, account, recipient, amount, minimumOutput,
  }
  const empty = { proposals: [], ranking: 'stable' as const, unavailableProviders: [] }
  if (![request.id, request.sourceAsset, request.destinationAsset].every(value =>
      typeof value === 'string' && /^[a-zA-Z0-9:._-]{1,256}$/.test(value)) ||
      ![request.account, request.recipient].every(value => typeof value === 'string' && isAddress(value) && value !== zeroAddress) ||
      !integer(request.amount) || BigInt(request.amount) === 0n || !integer(request.minimumOutput) ||
      BigInt(request.minimumOutput) === 0n || !['security-first', 'lowest-cost', 'fastest'].includes(input.mode) ||
      !Array.isArray(input.adapters) || input.adapters.length > 20 ||
      new Set(input.adapters.map(adapter => adapter.id)).size !== input.adapters.length) return empty
  if (input.adapters.length === 0) return empty
  const initialPolicy = await boundedPolicy(input.emergency)
  const results = await Promise.all(input.adapters.map(async adapter => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      // Snapshot trusted route/evidence before awaiting an untrusted provider.
      const route = structuredClone(adapter.route), evidence = structuredClone(adapter.evidence), providerId = adapter.id
      if ((route.providerId !== undefined && route.providerId !== providerId) ||
          (providerId.toLowerCase() === 'hyperlane' && route.providerId === undefined) ||
          route.source.chainId === route.destination.chainId || !canRequestQuoteWithEvidence(route, evidence, initialPolicy, input.now()) ||
          !sameRequest({ ...request, source: route.source, destination: route.destination }, request)) return null
      const configDigest = JSON.stringify([route, evidence])
      const task = async () => {
        const raw = await adapter.propose(structuredClone(request), controller.signal)
        if (controller.signal.aborted) return null
        const verificationPolicy = await boundedPolicy(input.emergency)
        if (controller.signal.aborted || adapter.id !== providerId || JSON.stringify([adapter.route, adapter.evidence]) !== configDigest ||
            !canRequestQuoteWithEvidence(route, evidence, verificationPolicy, input.now())) return null
        const verified = await adapter.verify(raw, structuredClone(request))
        if (controller.signal.aborted) return null
        if (!verified) return null
        const proposal = structuredClone(verified)
        if (!sameRequest(proposal.request, request) ||
            proposal.quote.amount !== request.amount || proposal.quote.minimumOutput !== request.minimumOutput ||
            !feeIdentity(proposal.feeUnit) ||
            (proposal.deliverySeconds !== undefined && (!Number.isSafeInteger(proposal.deliverySeconds) || proposal.deliverySeconds < 0))) return null
        const decision = evaluateTransaction({ route, evidence, quote: proposal.quote, transaction: proposal.transaction,
          expectedAccount: request.account, expectedRecipient: request.recipient, expectedAmount: request.amount,
          emergency: verificationPolicy, now: input.now() })
        return decision.allowed && !controller.signal.aborted ? { providerId, proposal, route, evidence, configDigest } : null
      }
      return await Promise.race([task(), new Promise<null>(resolve => {
        timer = setTimeout(() => { controller.abort(); resolve(null) }, 5000)
      })])
    } catch { return null }
    finally { if (timer !== undefined) clearTimeout(timer) }
  }))
  // Recheck clock/emergency after all providers settle; an early result may expire.
  const emergency = await boundedPolicy(input.emergency)
  const now = input.now()
  const accepted = results.filter((result): result is Candidate => Boolean(result)).filter(result => {
    const adapter = input.adapters.find(adapter => adapter.id === result.providerId)!
    if (JSON.stringify([adapter.route, adapter.evidence]) !== result.configDigest ||
        !sameRequest({ ...request, source: result.route.source, destination: result.route.destination }, request)) return false
    return evaluateTransaction({ route: result.route, evidence: result.evidence, quote: result.proposal.quote,
      transaction: result.proposal.transaction, expectedAccount: request.account, expectedRecipient: request.recipient,
      expectedAmount: request.amount, emergency, now }).allowed
  })
  const proposals: RankedProposal[] = accepted.map(({ providerId, proposal }) => ({ providerId, proposal }))
  const unavailableProviders = input.adapters.filter(adapter => !proposals.some(result => result.providerId === adapter.id)).map(adapter => adapter.id)
  let ranking: 'stable' | 'comparable' = 'stable'
  if (input.mode === 'lowest-cost' && proposals.length > 0 && proposals.every(item => item.proposal.feeUnit === proposals[0].proposal.feeUnit)) {
    proposals.sort((a, b) => BigInt(a.proposal.quote.fee) < BigInt(b.proposal.quote.fee) ? -1 : BigInt(a.proposal.quote.fee) > BigInt(b.proposal.quote.fee) ? 1 : 0)
    ranking = 'comparable'
  } else if (input.mode === 'fastest' && proposals.length > 0 && proposals.every(item => item.proposal.deliverySeconds !== undefined)) {
    proposals.sort((a, b) => a.proposal.deliverySeconds! - b.proposal.deliverySeconds!)
    ranking = 'comparable'
  }
  return { proposals, ranking, unavailableProviders }
}
