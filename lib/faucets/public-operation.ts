import 'server-only'
import { keccak256, toHex, type Hex } from 'viem'
import { managedClaims, type ManagedFaucetPolicy } from './managed-claims'
import { publicFaucetPreparation } from './public-preparation'
import { publicFaucetFundingRequirement } from './public-policy'
import { decodePublicFaucetLedger, PUBLIC_FAUCET_LEDGER_KEY, publicFaucetReservations, type FaucetControlStore, type VerifiedFaucetApplicant } from './public-reservations'
import { publicFaucetSettlement, type PublicClaimCanonicalReceipt } from './public-settlement'
import { restrictedFaucetSigner, type FaucetSigningRecord, type FaucetSigningReservation } from './restricted-signer'

export interface PublicFaucetOperationResult {
  status: 'broadcast' | 'confirmed' | 'failed' | 'recovery-required' | 'unavailable' | 'denied' | 'duplicate' | 'cooldown' | 'quota' | 'treasury' | 'conflict' | 'unknown'
  transactionHash?: Hex
}
type Treasury = { chainId: number; genesisHash: string; address: string; balance: bigint; latestNonce: number; pendingNonce: number }
export interface PublicFaucetOperationDependencies {
  /** Current server-authenticated GitHub account and ownership-verified EOA session. */
  authenticateApplicant: () => Promise<VerifiedFaucetApplicant | null>
  /** Consumes the one-use server-verified ownership and CAPTCHA admission. */
  authorizeAdmission: (proof: unknown, requestId: string) => Promise<VerifiedFaucetApplicant | null>
  /** Hosted qualification and explicit remaining lifetime signing allocation,
   * independent of rolling public quotas. Never a client flag or automatic refill. */
  executionQualified: () => Promise<boolean>
  readTreasury: () => Promise<Treasury | null>
  signer: {
    authorize: (intent: Readonly<FaucetSigningReservation>) => Promise<boolean>
    signNativeTestClaim: (intent: Readonly<FaucetSigningReservation>) => Promise<Hex>
    broadcastSignedClaim: (raw: Hex) => Promise<Hex>
  }
  readCanonicalReceipt: (context: Readonly<{ requestId: string; record: FaucetSigningRecord }>) => Promise<PublicClaimCanonicalReceipt | null>
  /** Server-side recovery authority independent of public signing enablement. */
  authorizeRecovery: (requestId: string) => Promise<boolean>
  now?: () => number
}

/** Composes the existing durable controls. This factory has no environment,
 * credential or HTTP binding. A qualified server host must supply every trusted
 * dependency. Uncertain operations remain locked; recovery never signs/resends. */
export function publicFaucetOperation(policy: ManagedFaucetPolicy, store: FaucetControlStore, dependencies: PublicFaucetOperationDependencies) {
  const p = structuredClone(policy), now = dependencies.now ?? Date.now
  const managed = managedClaims(p, store, now)
  const same = (a: VerifiedFaucetApplicant | null, b: VerifiedFaucetApplicant) => a !== null && a.accountDigest === b.accountDigest &&
    a.wallet.toLowerCase() === b.wallet.toLowerCase() && a.githubCreatedAt === b.githubCreatedAt
  const ledger = async () => decodePublicFaucetLedger(await store.get(PUBLIC_FAUCET_LEDGER_KEY))
  const qualifiedTreasury = (t: Treasury | null): t is Treasury => t !== null && t.chainId === p.chainId && t.genesisHash === p.genesisHash &&
    t.address.toLowerCase() === p.treasuryAddress.toLowerCase() && typeof t.balance === 'bigint' && t.balance >= 0n && t.balance < 2n ** 256n &&
    Number.isSafeInteger(t.latestNonce) && t.latestNonce >= 0 && t.latestNonce === t.pendingNonce
  const preparation = publicFaucetPreparation(p, store, {
    authorizePreparation: dependencies.authorizeRecovery, readTreasury: dependencies.readTreasury, now,
    verifyFinality: async (id, reservation) => {
      const evidence = await settlement.verifySettlement(id, null), claim = (await ledger()).claims.find(item => item.id === id)
      return evidence && claim ? { requestDigest: keccak256(toHex(id)), reservation, sender: p.treasuryAddress, recipient: claim.wallet,
        chainId: p.chainId, genesisHash: p.genesisHash, amountBaseUnits: p.amountBaseUnits, transactionHash: evidence.transactionHash,
        finalized: true, outcome: evidence.outcome } : null
    },
  })
  const readRecord = async (reservation: string) => {
    const archived = await preparation.readSigningRecord(reservation)
    if (archived) return archived
    const active = await preparation.recovery()
    if (!active || active.reservation !== reservation) return null
    return managed.signingJournal({ requestId: active.requestId, recipient: active.wallet }, reservation).read(reservation)
  }
  const settlement = publicFaucetSettlement(p, { store, readBinding: preparation.readBinding,
    journal: { read: readRecord }, readCanonicalReceipt: dependencies.readCanonicalReceipt, now })
  const recoveryControls = publicFaucetReservations(store, { authorizeApplicant: async () => null, authorizeOperator: async () => null,
    executionQualified: async () => false, ...settlement, now })

  async function reconcile(id: string): Promise<PublicFaucetOperationResult> {
    const binding = await preparation.readBinding(id)
    if (!binding) return { status: 'recovery-required' }
    const record = await readRecord(binding.reservation)
    if (!record) return { status: 'recovery-required' }
    const recovered = await restrictedFaucetSigner(p, { read: async () => structuredClone(record), replace: async () => false }, {
      authorize: async () => false, signNativeTestClaim: async () => { throw Error('Recovery only.') },
      broadcastSignedClaim: async () => { throw Error('Recovery only.') }, now,
    }).recovery(binding.reservation)
    if (!recovered?.hash) return { status: 'recovery-required' }
    const transactionHash = recovered.hash
    if (!await recoveryControls.recordBroadcast(id, null)) return { status: 'recovery-required', transactionHash }
    if (!await recoveryControls.reconcile(id, null)) return { status: 'broadcast', transactionHash }
    const claim = (await ledger()).claims.find(item => item.id === id)
    if (!claim || !['confirmed', 'failed'].includes(claim.status) || claim.transactionHash !== transactionHash) return { status: 'recovery-required', transactionHash }
    if (await preparation.releaseTerminal(id) !== 'released') return { status: 'recovery-required', transactionHash }
    return { status: claim.status as 'confirmed' | 'failed', transactionHash }
  }

  return {
    async submit(id: string, proof: unknown): Promise<PublicFaucetOperationResult> {
      try {
        if (!/^[a-zA-Z0-9_-]{16,128}$/.test(id) || await dependencies.executionQualified() !== true) return { status: 'unavailable' }
        const applicant = structuredClone(await dependencies.authenticateApplicant())
        if (!applicant) return { status: 'denied' }
        const initial = await ledger(), policySnapshot = JSON.stringify(initial.policy)
        if (initial.paused || initial.policy.chainId !== p.chainId || initial.policy.genesisHash !== p.genesisHash ||
          initial.policy.amountBaseUnits !== p.amountBaseUnits || initial.policy.dailyAmountBaseUnits !== p.dailyCapBaseUnits) return { status: 'unavailable' }
        const maximumFee = BigInt(p.maxGasPerClaim!) * BigInt(p.maxFeePerGasBaseUnits!)
        const treasury = structuredClone(await dependencies.readTreasury())
        if (!qualifiedTreasury(treasury)) return { status: 'unavailable' }
        const boundary = async (intent?: Readonly<FaucetSigningReservation>) => {
          if (await dependencies.executionQualified() !== true || !same(await dependencies.authenticateApplicant(), applicant)) return false
          const current = await ledger(), claim = current.claims.find(item => item.id === id)
          if (current.paused || JSON.stringify(current.policy) !== policySnapshot || !claim || claim.status !== 'reserved' ||
            claim.accountDigest !== applicant.accountDigest || claim.wallet !== applicant.wallet.toLowerCase() || claim.amount !== p.amountBaseUnits ||
            claim.maximumFee !== maximumFee.toString()) return false
          const observed = structuredClone(await dependencies.readTreasury())
          const outstanding = current.claims.filter(item => item.id !== id && ['reserved', 'broadcast'].includes(item.status))
            .reduce((sum, item) => sum + BigInt(item.amount) + BigInt(item.maximumFee), 0n)
          if (!qualifiedTreasury(observed) || observed.latestNonce !== treasury.latestNonce ||
            observed.balance < publicFaucetFundingRequirement(current.policy, maximumFee, outstanding)) return false
          return !intent || intent.nonce === treasury.latestNonce && intent.recipient.toLowerCase() === claim.wallet && intent.amountBaseUnits === claim.amount
        }
        const controls = publicFaucetReservations(store, { authorizeApplicant: async (value, requestId) => {
          if (requestId !== id || !same(await dependencies.authenticateApplicant(), applicant)) return null
          const verified = await dependencies.authorizeAdmission(value, id)
          return same(verified, applicant) && same(await dependencies.authenticateApplicant(), applicant) ? verified : null
        }, authorizeOperator: async () => null, executionQualified: dependencies.executionQualified, now })
        const reserved = await controls.reserve(id, proof, treasury.balance, maximumFee)
        if (reserved.status !== 'reserved') return { status: reserved.status }
        const prepared = publicFaucetPreparation(p, store, { authorizePreparation: async request => request === id && await boundary(),
          readTreasury: dependencies.readTreasury, now })
        if (await prepared.prepare(id) !== 'prepared') return { status: 'recovery-required' }
        const binding = await prepared.readBinding(id)
        if (!binding) return { status: 'recovery-required' }
        const journal = managed.signingJournal({ requestId: id, recipient: applicant.wallet }, binding.reservation)
        const signer = restrictedFaucetSigner(p, journal, {
          authorize: async intent => await boundary(intent) && await dependencies.signer.authorize(intent) === true && await boundary(intent),
          signNativeTestClaim: dependencies.signer.signNativeTestClaim, broadcastSignedClaim: dependencies.signer.broadcastSignedClaim, now,
        })
        const hash = await signer.signOnce(binding.reservation)
        if (!hash) return { status: 'recovery-required' }
        if (await signer.broadcastOnce(binding.reservation) !== hash) return { status: 'recovery-required', transactionHash: hash }
        if (!await recoveryControls.recordBroadcast(id, null)) return { status: 'recovery-required', transactionHash: hash }
        // Finality and terminal nonce release need separate recovery authority.
        return await dependencies.authorizeRecovery(id) === true ? await reconcile(id) : { status: 'broadcast', transactionHash: hash }
      } catch { return { status: 'unknown' } }
    },
    async recover(id: string): Promise<PublicFaucetOperationResult> {
      try {
        if (!/^[a-zA-Z0-9_-]{16,128}$/.test(id) || await dependencies.authorizeRecovery(id) !== true) return { status: 'denied' }
        return await reconcile(id)
      } catch { return { status: 'unknown' } }
    },
  }
}
