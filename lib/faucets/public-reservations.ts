import 'server-only'
import { isAddress, keccak256, toHex } from 'viem'
import { checkedPublicPolicy, publicFaucetFundingRequirement, type PublicFaucetPolicy } from './public-policy'
import { COMPARE_SETTLEMENT_JOURNAL } from '@/lib/settlement/journal'

export interface FaucetControlStore {
  get(key: string): Promise<unknown>
  eval(script: string, keys: string[], args: string[]): Promise<unknown>
}
export interface VerifiedFaucetApplicant {
  /** Keyed digest derived from a server-verified immutable GitHub numeric ID. */
  accountDigest: string
  wallet: string
  githubCreatedAt: number
}
type Claim = {
  id: string; accountDigest: string; wallet: string; reservedAt: number; amount: string; maximumFee: string
  status: 'reserved' | 'broadcast' | 'confirmed' | 'failed' | 'cancelled-unsigned'
  cancelledAt?: number; dispositionActor?: string
  transactionHash?: string; finalizedAt?: number
}
type Audit = { at: number; actor: string; action: 'pause' | 'configure'; previousPolicy: string; nextPolicy: string; paused: boolean }
export type PublicFaucetLedger = { version: 1; paused: boolean; policy: PublicFaucetPolicy; claims: Claim[]; audit: Audit[] }
export const PUBLIC_FAUCET_LEDGER_KEY = 'shipyard:public-faucet:controls:v1'
const hash = (value: string) => typeof value === 'string' && /^0x[0-9a-f]{64}$/.test(value) && !/^0x0+$/.test(value)
const requestId = (value: string) => typeof value === 'string' && /^[a-zA-Z0-9_-]{16,128}$/.test(value)
const time = (value: number) => Number.isSafeInteger(value) && value >= 0
const accountedAt = (claim: Claim) => claim.cancelledAt ?? claim.finalizedAt
const quantity = (value: string) => typeof value === 'string' && /^(0|[1-9][0-9]{0,77})$/.test(value) && BigInt(value) < 2n ** 256n

export function decodePublicFaucetLedger(raw: unknown): PublicFaucetLedger {
  if (typeof raw !== 'string' || new TextEncoder().encode(raw).length > 2 * 1024 * 1024) throw new Error('Faucet controls unavailable.')
  const ledger = JSON.parse(raw) as PublicFaucetLedger
  if (ledger.version !== 1 || typeof ledger.paused !== 'boolean' || !Array.isArray(ledger.claims) || ledger.claims.length > 4096 ||
      !Array.isArray(ledger.audit) || ledger.audit.length > 4096) throw new Error('Invalid faucet ledger.')
  checkedPublicPolicy(ledger.policy)
  const ids = new Set<string>(), transactions = new Set<string>(), activeAccounts = new Set<string>(), activeWallets = new Set<string>()
  let previous = 0
  for (const claim of ledger.claims) {
    if (!requestId(claim.id) || ids.has(claim.id) || !hash(claim.accountDigest) ||
        !isAddress(claim.wallet) || /^0x0{40}$/i.test(claim.wallet) || claim.wallet !== claim.wallet.toLowerCase() ||
        !time(claim.reservedAt) || claim.reservedAt < previous || !quantity(claim.amount) || BigInt(claim.amount) === 0n || !quantity(claim.maximumFee))
      throw new Error('Invalid faucet claim record.')
    ids.add(claim.id); previous = claim.reservedAt
    if (!['reserved', 'broadcast', 'confirmed', 'failed', 'cancelled-unsigned'].includes(claim.status)) throw new Error('Invalid faucet claim state.')
    if (claim.status === 'reserved' && (claim.transactionHash !== undefined || claim.finalizedAt !== undefined)) throw new Error('Invalid reservation.')
    if (claim.status === 'cancelled-unsigned' && (claim.transactionHash !== undefined || claim.finalizedAt !== undefined || !time(claim.cancelledAt!) || claim.cancelledAt! < claim.reservedAt || !hash(claim.dispositionActor!))) throw new Error('Invalid unsigned disposition.')
    if (claim.status !== 'cancelled-unsigned' && (claim.cancelledAt !== undefined || claim.dispositionActor !== undefined)) throw new Error('Unexpected disposition.')
    if (claim.status !== 'reserved' && claim.status !== 'cancelled-unsigned') {
      if (!claim.transactionHash || !hash(claim.transactionHash) || transactions.has(claim.transactionHash)) throw new Error('Invalid transaction identity.')
      transactions.add(claim.transactionHash)
    }
    if (claim.status === 'broadcast' && claim.finalizedAt !== undefined) throw new Error('Invalid broadcast state.')
    if (claim.status === 'confirmed' || claim.status === 'failed') {
      if (!time(claim.finalizedAt!) || claim.finalizedAt! < claim.reservedAt) throw new Error('Invalid settlement time.')
    } else if (claim.status !== 'cancelled-unsigned') {
      if (activeAccounts.has(claim.accountDigest) || activeWallets.has(claim.wallet)) throw new Error('Conflicting reservations.')
      activeAccounts.add(claim.accountDigest); activeWallets.add(claim.wallet)
    }
  }
  for (const entry of ledger.audit) if (!time(entry.at) || !hash(entry.actor) || !hash(entry.previousPolicy) || !hash(entry.nextPolicy) ||
      typeof entry.paused !== 'boolean' || !['pause', 'configure'].includes(entry.action)) throw new Error('Invalid faucet audit record.')
  return ledger
}

/** A preprovisioned ledger is mandatory. Ambiguous CAS outcomes are never retried. */
export function publicFaucetReservations(store: FaucetControlStore, dependencies: {
  authorizeApplicant: (proof: unknown, reservationId?: string) => Promise<VerifiedFaucetApplicant | null>
  authorizeOperator: (proof: unknown) => Promise<string | null>
  /** Trusted signer-journal lookup. Never derive this result from client JSON. */
  verifyBroadcast?: (id: string, proof: unknown) => Promise<{ wallet: string; amount: string; transactionHash: string; chainId: number; genesisHash: string } | null>
  /** Must authenticate canonical finality and exact native receipt accounting. */
  verifySettlement?: (id: string, proof: unknown) => Promise<{ transactionHash: string; finalizedAt: number; outcome: 'confirmed' | 'failed' } | null>
  executionQualified: () => Promise<boolean>
  now?: () => number
}) {
  const now = dependencies.now ?? Date.now
  async function snapshot() {
    const raw = await store.get(PUBLIC_FAUCET_LEDGER_KEY)
    return { raw: raw as string, ledger: decodePublicFaucetLedger(raw) }
  }
  const replace = async (raw: string, ledger: PublicFaucetLedger) => {
    const next = JSON.stringify(ledger)
    decodePublicFaucetLedger(next)
    return await store.eval(COMPARE_SETTLEMENT_JOURNAL, [PUBLIC_FAUCET_LEDGER_KEY], [raw, next]) === 'stored'
  }
  return {
    async personalHistory(proof: unknown) {
      const identity = structuredClone(await dependencies.authorizeApplicant(proof)), at = now()
      if (!identity || !hash(identity.accountDigest) || !isAddress(identity.wallet) || !time(at)) throw new Error('Claim authentication required.')
      const { ledger } = await snapshot()
      const wallet = identity.wallet.toLowerCase()
      if (ledger.claims.some(claim => claim.reservedAt > at || (accountedAt(claim) !== undefined && accountedAt(claim)! > at))) throw new Error('Invalid faucet clock.')
      const relevant = ledger.claims.filter(claim => claim.accountDigest === identity.accountDigest || claim.wallet === wallet)
      const pending = relevant.some(claim => claim.status === 'reserved' || claim.status === 'broadcast')
      const eligibleAt = relevant.reduce((latest, claim) => Math.max(latest, (accountedAt(claim) ?? claim.reservedAt) + ledger.policy.cooldownMs), 0)
      return { pending, nextEligibleAt: pending ? null : Math.max(eligibleAt, identity.githubCreatedAt + ledger.policy.minimumGithubAgeMs),
        claims: relevant.filter(claim => claim.accountDigest === identity.accountDigest && claim.wallet === wallet)
          .map(claim => ({ id: claim.id, amount: claim.amount, status: claim.status, transactionHash: claim.transactionHash, finalizedAt: claim.finalizedAt })) }
    },
    async recordBroadcast(id: string, proof: unknown) {
      try {
        if (!requestId(id) || !dependencies.verifyBroadcast) return false
        const verified = structuredClone(await dependencies.verifyBroadcast(id, proof))
        const { raw, ledger } = await snapshot(), claim = ledger.claims.find(item => item.id === id)
        if (!claim || !verified || verified.chainId !== ledger.policy.chainId || verified.genesisHash !== ledger.policy.genesisHash ||
            verified.wallet.toLowerCase() !== claim.wallet || verified.amount !== claim.amount || !hash(verified.transactionHash)) return false
        if (claim.status !== 'reserved') return claim.transactionHash === verified.transactionHash
        claim.status = 'broadcast'; claim.transactionHash = verified.transactionHash
        return await replace(raw, ledger)
      } catch { return false }
    },
    async reconcile(id: string, proof: unknown) {
      try {
        if (!requestId(id) || !dependencies.verifySettlement) return false
        const verified = structuredClone(await dependencies.verifySettlement(id, proof)), at = now()
        const { raw, ledger } = await snapshot(), claim = ledger.claims.find(item => item.id === id)
        if (!claim || !verified || !time(at) || !time(verified.finalizedAt) || verified.finalizedAt > at || verified.finalizedAt < claim.reservedAt ||
            !['confirmed', 'failed'].includes(verified.outcome) || verified.transactionHash !== claim.transactionHash || !hash(verified.transactionHash)) return false
        if (claim.status !== 'broadcast') return claim.status === verified.outcome && claim.finalizedAt === verified.finalizedAt
        claim.status = verified.outcome; claim.finalizedAt = verified.finalizedAt
        return await replace(raw, ledger)
      } catch { return false }
    },
    async reserve(id: string, proof: unknown, treasuryBalance: bigint, maximumFee: bigint) {
      try {
        if (!requestId(id) || await dependencies.executionQualified() !== true) return { status: 'unavailable' } as const
        const identity = structuredClone(await dependencies.authorizeApplicant(proof, id)), at = now()
        if (!identity || !hash(identity.accountDigest) || !isAddress(identity.wallet) || /^0x0{40}$/i.test(identity.wallet) ||
            !time(at) || !time(identity.githubCreatedAt) || typeof treasuryBalance !== 'bigint' || treasuryBalance < 0n || treasuryBalance >= 2n ** 256n ||
            typeof maximumFee !== 'bigint' || maximumFee < 0n || maximumFee >= 2n ** 256n)
          return { status: 'denied' } as const
        const wallet = identity.wallet.toLowerCase()
        const { raw, ledger } = await snapshot(), policy = ledger.policy
        const previous = ledger.claims.find(claim => claim.id === id)
        if (previous) return { status: previous.accountDigest === identity.accountDigest && previous.wallet === wallet ? 'duplicate' : 'denied' } as const
        if (ledger.paused || ledger.claims.length >= 4096) return { status: 'unavailable' } as const
        if (at - identity.githubCreatedAt < policy.minimumGithubAgeMs || ledger.claims.some(claim =>
          claim.reservedAt > at || (accountedAt(claim) !== undefined && accountedAt(claim)! > at))) return { status: 'denied' } as const
        const amount = BigInt(policy.amountBaseUnits), day = Math.floor(at / 86400000)
        if (ledger.claims.some(claim => claim.accountDigest === identity.accountDigest || claim.wallet === wallet ?
          ['reserved', 'broadcast'].includes(claim.status) || at - (accountedAt(claim) ?? claim.reservedAt) < policy.cooldownMs : false))
          return { status: 'cooldown' } as const
        // Every unresolved payout remains exposure in each current window,
        // including reservations delayed across UTC days or rolling weeks.
        const daily = ledger.claims.filter(claim => accountedAt(claim) === undefined || Math.floor(accountedAt(claim)! / 86400000) === day)
        const weekly = ledger.claims.filter(claim => accountedAt(claim) === undefined || at - accountedAt(claim)! < 7 * 86400000)
        if (daily.length >= policy.dailyClaims || daily.reduce((sum, claim) => sum + BigInt(claim.amount), amount) > BigInt(policy.dailyAmountBaseUnits) ||
            weekly.reduce((sum, claim) => sum + BigInt(claim.amount), amount) > BigInt(policy.weeklyAmountBaseUnits)) return { status: 'quota' } as const
        const outstanding = ledger.claims.filter(claim => claim.status === 'reserved' || claim.status === 'broadcast')
          .reduce((sum, claim) => sum + BigInt(claim.amount) + BigInt(claim.maximumFee), 0n)
        if (treasuryBalance < publicFaucetFundingRequirement(policy, maximumFee, outstanding)) return { status: 'treasury' } as const
        ledger.claims.push({ id, accountDigest: identity.accountDigest, wallet, reservedAt: at, amount: amount.toString(), maximumFee: maximumFee.toString(), status: 'reserved' })
        if (await dependencies.executionQualified() !== true) return { status: 'unavailable' } as const
        return { status: await replace(raw, ledger) ? 'reserved' : 'conflict' } as const
      } catch { return { status: 'unknown' } as const }
    },
    async configure(proof: unknown, policy: PublicFaucetPolicy, paused: boolean) {
      try {
        const requestedPolicy = structuredClone(policy)
        const actor = await dependencies.authorizeOperator(proof), at = now()
        if (!actor || !hash(actor) || !time(at) || typeof paused !== 'boolean' || (!paused && await dependencies.executionQualified() !== true)) return false
        const checked = checkedPublicPolicy(requestedPolicy), { raw, ledger } = await snapshot()
        if (ledger.audit.length >= 4096 || ledger.audit.some(entry => entry.at > at)) return false
        const changed = JSON.stringify(checked) !== JSON.stringify(ledger.policy)
        if (ledger.claims.some(claim => claim.reservedAt > at || (accountedAt(claim) !== undefined && accountedAt(claim)! > at))) return false
        if (changed && ledger.claims.some(claim => accountedAt(claim) === undefined)) return false
        const daily = ledger.claims.filter(claim => accountedAt(claim) === undefined || Math.floor(accountedAt(claim)! / 86400000) === Math.floor(at / 86400000))
        const weekly = ledger.claims.filter(claim => accountedAt(claim) === undefined || at - accountedAt(claim)! < 7 * 86400000)
        if (changed && (daily.length > checked.dailyClaims ||
          daily.reduce((sum, claim) => sum + BigInt(claim.amount), 0n) > BigInt(checked.dailyAmountBaseUnits) ||
          weekly.reduce((sum, claim) => sum + BigInt(claim.amount), 0n) > BigInt(checked.weeklyAmountBaseUnits))) return false
        ledger.audit.push({ at, actor, action: JSON.stringify(checked) === JSON.stringify(ledger.policy) ? 'pause' : 'configure',
          previousPolicy: keccak256(toHex(JSON.stringify(ledger.policy))), nextPolicy: keccak256(toHex(JSON.stringify(checked))), paused })
        ledger.policy = checked; ledger.paused = paused
        return await replace(raw, ledger)
      } catch { return false }
    },
    /** Exposes no mutable identity material in public accounting. */
    async publicSummary() {
      const { ledger } = await snapshot(), at = now()
      if (!time(at) || ledger.claims.some(claim => claim.reservedAt > at || (accountedAt(claim) !== undefined && accountedAt(claim)! > at))) throw new Error('Invalid faucet clock.')
      const confirmed = ledger.claims.filter(claim => claim.status === 'confirmed')
      // The same conservative windows used by reservation admission. Unresolved
      // claims remain budget exposure even after a UTC day or rolling week ends.
      const daily = ledger.claims.filter(claim => accountedAt(claim) === undefined || Math.floor(accountedAt(claim)! / 86400000) === Math.floor(at / 86400000))
      const weekly = ledger.claims.filter(claim => accountedAt(claim) === undefined || at - accountedAt(claim)! < 7 * 86400000)
      const dailyUsed = daily.reduce((sum, claim) => sum + BigInt(claim.amount), 0n)
      const weeklyUsed = weekly.reduce((sum, claim) => sum + BigInt(claim.amount), 0n)
      const dailyRemaining = BigInt(ledger.policy.dailyAmountBaseUnits) > dailyUsed ? BigInt(ledger.policy.dailyAmountBaseUnits) - dailyUsed : 0n
      const weeklyRemaining = BigInt(ledger.policy.weeklyAmountBaseUnits) > weeklyUsed ? BigInt(ledger.policy.weeklyAmountBaseUnits) - weeklyUsed : 0n
      const dailyClaimsRemaining = Math.max(0, ledger.policy.dailyClaims - daily.length)
      const wholeAmountCapacity = (dailyRemaining < weeklyRemaining ? dailyRemaining : weeklyRemaining) / BigInt(ledger.policy.amountBaseUnits)
      const outstanding = ledger.claims.filter(claim => claim.status === 'reserved' || claim.status === 'broadcast')
        .reduce((sum, claim) => sum + BigInt(claim.amount) + BigInt(claim.maximumFee), 0n)
      return { policy: structuredClone(ledger.policy), dailyClaimsRemaining, dailyAmountRemainingBaseUnits: dailyRemaining.toString(),
        weeklyAmountRemainingBaseUnits: weeklyRemaining.toString(),
        wholeClaimCapacity: Number(wholeAmountCapacity < BigInt(dailyClaimsRemaining) ? wholeAmountCapacity : BigInt(dailyClaimsRemaining)),
        outstandingReservedBaseUnits: outstanding.toString(), requiredBeforeNextFeeBaseUnits: publicFaucetFundingRequirement(ledger.policy, 0n, outstanding).toString(),
        paused: ledger.paused, totalBaseUnits: confirmed.reduce((sum, claim) => sum + BigInt(claim.amount), 0n).toString(),
        recipients: new Set(confirmed.map(claim => claim.wallet)).size,
        recent: [...confirmed].sort((a, b) => b.finalizedAt! - a.finalizedAt!).slice(0, 10)
          .map(claim => ({ transactionHash: claim.transactionHash!, amount: claim.amount, finalizedAt: claim.finalizedAt! })),
        daily: Array.from({ length: 7 }, (_, index) => {
          const day = Math.floor(at / 86400000) - 6 + index
          return { day, amountBaseUnits: confirmed.filter(claim => Math.floor(claim.finalizedAt! / 86400000) === day)
            .reduce((sum, claim) => sum + BigInt(claim.amount), 0n).toString() }
        }),
        policyDigest: keccak256(toHex(JSON.stringify(ledger.policy))) }
    },
  }
}
