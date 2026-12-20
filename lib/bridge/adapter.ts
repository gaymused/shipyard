import 'server-only'
import { canRequestQuoteWithEvidence, evaluateTransaction, type EmergencyPolicy } from '@/lib/guardian/policy'
import { orchestrateRoutes, type AdapterProposal, type RouteRequest, type VerifiedAdapter } from '@/lib/interoperability/orchestrate'
import { settlementRecovery } from '@/lib/settlement/journal'
import { settlementReplayKey, type SettlementIdentity, type SettlementState } from '@/lib/settlement/monitor'

/** Server-side unsigned integration contract. No configured adapter, wallet,
 * broadcast, approval, route registry or execution authority is supplied here. */
export function bridgeAdapter(input: {
  adapter: VerifiedAdapter
  emergency: () => Promise<EmergencyPolicy>
  now: () => number
  readSettlement: (identity: SettlementIdentity) => Promise<SettlementState>
}) {
  // Retain deployment identity for pending operations across live registry edits.
  // After restart, operators must construct a monitor from the original archived
  // route revision. A current route must never rewrite historical references.
  const monitoring = structuredClone({ providerId: input.adapter.id, route: input.adapter.route })
  const handles = new Map<string, { proposal: AdapterProposal; configuration: string }>()
  const configuration = () => JSON.stringify([input.adapter.id, input.adapter.route, input.adapter.evidence])
  const initialConfiguration = configuration()
  async function policy() {
    let timer: ReturnType<typeof setTimeout> | undefined
    try { return await Promise.race([input.emergency(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Error('Policy unavailable.')), 1000)
    })]) } finally { if (timer !== undefined) clearTimeout(timer) }
  }
  function prune() {
    const time = input.now()
    if (!Number.isSafeInteger(time) || time < 0) { handles.clear(); throw Error('Invalid clock.') }
    for (const [key, value] of handles) if (value.proposal.quote.expiresAt <= time) handles.delete(key)
  }
  function reference(identity: SettlementIdentity) {
    if (identity.routeId !== monitoring.route.id || identity.routeVersion !== monitoring.route.version ||
        identity.providerId !== monitoring.providerId ||
        identity.sourceChain !== `eip155:${monitoring.route.source.chainId}:${monitoring.route.source.genesisHash}` ||
        identity.destinationChain !== `eip155:${monitoring.route.destination.chainId}:${monitoring.route.destination.genesisHash}`)
      throw Error('Settlement reference does not match this adapter.')
    return structuredClone(identity)
  }
  async function getStatus(identity: SettlementIdentity) {
    const expected = reference(identity)
    const key = settlementReplayKey(expected)
    const state = structuredClone(await input.readSettlement(expected))
    if (settlementReplayKey(state.identity) !== key) throw Error('Settlement identity changed.')
    return state
  }
  return {
    async supports(request: RouteRequest): Promise<boolean> {
      try {
        if (configuration() !== initialConfiguration) return false
        const route = structuredClone(input.adapter.route)
        const evidence = structuredClone(input.adapter.evidence)
        const emergency = await policy()
        return configuration() === initialConfiguration && route.source.chainId !== route.destination.chainId &&
          (route.providerId === monitoring.providerId ||
            (route.providerId === undefined && monitoring.providerId.toLowerCase() !== 'hyperlane')) &&
          canRequestQuoteWithEvidence(route, evidence, emergency, input.now()) &&
          JSON.stringify([route.source, route.destination]) === JSON.stringify([request.source, request.destination])
      } catch { return false }
    },
    async quote(request: RouteRequest): Promise<{ handle: string; proposal: AdapterProposal } | null> {
      try {
        prune()
        if (handles.size >= 64 || configuration() !== initialConfiguration) return null
        const before = configuration()
        const result = await orchestrateRoutes({ request: structuredClone(request), adapters: [input.adapter],
          mode: 'security-first', emergency: input.emergency, now: input.now })
        if (before !== configuration() || result.proposals.length !== 1) return null
        const proposal = structuredClone(result.proposals[0].proposal), handle = crypto.randomUUID()
        // Recheck capacity after concurrent requests settle.
        prune()
        if (handles.size >= 64) return null
        handles.set(handle, { proposal, configuration: before })
        return { handle, proposal: structuredClone(proposal) }
      } catch { return null }
    },
    async buildTransactions(handle: string, currentRequest: RouteRequest) {
      try {
        prune()
        const reviewedRequest = structuredClone(currentRequest)
        const requestFingerprint = JSON.stringify(reviewedRequest)
        const saved = handles.get(handle)
        // A handle is consumed even when review fails. It is never signing authority.
        handles.delete(handle)
        if (!saved || saved.configuration !== configuration() ||
            JSON.stringify(saved.proposal.request) !== requestFingerprint) return null
        const emergency = await policy()
        if (saved.configuration !== configuration() || JSON.stringify(currentRequest) !== requestFingerprint) return null
        const p = saved.proposal, request = p.request
        const decision = evaluateTransaction({ route: structuredClone(input.adapter.route),
          evidence: structuredClone(input.adapter.evidence), quote: p.quote, transaction: p.transaction,
          expectedAccount: request.account, expectedRecipient: request.recipient,
          expectedAmount: request.amount, emergency, now: input.now() })
        return decision.allowed ? [structuredClone(p.transaction)] : null
      } catch { return null }
    },
    getStatus,
    async getRecoveryOptions(identity: SettlementIdentity) {
      // Emergency initiation pauses intentionally do not block original monitoring.
      return settlementRecovery(await getStatus(identity))
    },
  }
}
