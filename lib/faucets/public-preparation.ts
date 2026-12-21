import 'server-only'
import { isAddress, keccak256, toHex, type Hex } from 'viem'
import { managedClaims, managedFaucetPolicyDigest, type ManagedFaucetPolicy, type ReconciledClaim } from './managed-claims'
import { decodePublicFaucetLedger, PUBLIC_FAUCET_LEDGER_KEY, type FaucetControlStore } from './public-reservations'
import { publicFaucetFundingRequirement, FAUCET_PUBLIC_DEFAULTS } from './public-policy'
import { COMPARE_SETTLEMENT_JOURNAL } from '@/lib/settlement/journal'
import { restrictedFaucetSigner, type FaucetSigningRecord, type FaucetSigningReservation } from './restricted-signer'

export const PUBLIC_PREPARATION_KEY = 'shipyard:public-faucet:preparation:v1'
type Active = { requestId: string; policyDigest: string; nonce: number; wallet: string; expiresAt: number; maximumFee: string;
  stage: 'allocating' | 'bound' | 'prepared'; reservation?: string; signingSnapshot?: string }
type Terminal = Active & { reservation: string; transactionHash: string; outcome: 'confirmed' | 'failed' }
export type UnsignedDisposition = Active & { reservation: string; cancelledAt: number; dispositionActor: string }
type Control = { unsignedDispositions?: UnsignedDisposition[]; version: 1; policyDigest: string; active: Active | null; history: Terminal[] }
export function decodePublicPreparation(raw: unknown, digest: string): Control {
  if (typeof raw !== 'string' || raw.length > 2 * 1024 * 1024) throw Error('Preparation control unavailable.')
  const value = JSON.parse(raw) as Control
  if (value.version !== 1 || value.policyDigest !== digest || !('active' in value) || !Array.isArray(value.history) || value.history.length > 4096) throw Error('Invalid preparation control.')
  const a = value.active
  if (a?.signingSnapshot !== undefined && (a.stage !== 'prepared' || typeof a.signingSnapshot !== 'string' || a.signingSnapshot.length > 16384)) throw Error('Invalid archived signing record.')
  if (a !== null && (!a || !/^[a-zA-Z0-9_-]{16,128}$/.test(a.requestId) || a.policyDigest !== digest || !Number.isSafeInteger(a.nonce) || a.nonce < 0 ||
    !isAddress(a.wallet) || !Number.isSafeInteger(a.expiresAt) || !/^(0|[1-9][0-9]{0,77})$/.test(a.maximumFee) ||
    !['allocating', 'bound', 'prepared'].includes(a.stage) ||
    (a.stage === 'allocating' ? a.reservation !== undefined : typeof a.reservation !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(a.reservation)))) throw Error('Invalid preparation state.')
  const requests = new Set<string>(), reservations = new Set<string>(), hashes = new Set<string>()
  for (const item of value.history) {
    if (!item || typeof item.signingSnapshot !== 'string' || item.signingSnapshot.length > 16384 || item.stage !== 'prepared' || item.policyDigest !== digest || !/^[a-zA-Z0-9_-]{16,128}$/.test(item.requestId) ||
        !Number.isSafeInteger(item.nonce) || item.nonce < 0 || !isAddress(item.wallet) || !Number.isSafeInteger(item.expiresAt) ||
        !/^(0|[1-9][0-9]{0,77})$/.test(item.maximumFee) || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(item.reservation) ||
        !/^0x[0-9a-f]{64}$/.test(item.transactionHash) || !['confirmed', 'failed'].includes(item.outcome) || requests.has(item.requestId) ||
        reservations.has(item.reservation) || hashes.has(item.transactionHash)) throw Error('Invalid retained preparation binding.')
    requests.add(item.requestId); reservations.add(item.reservation); hashes.add(item.transactionHash)
  }
  if (a && (requests.has(a.requestId) || (a.reservation && reservations.has(a.reservation)))) throw Error('Reused preparation binding.')
  if (value.unsignedDispositions !== undefined) {
    if (!Array.isArray(value.unsignedDispositions) || value.unsignedDispositions.length > 4096) throw Error('Invalid unsigned history.')
    for (const item of value.unsignedDispositions) {
      if (!item || item.stage !== 'prepared' || item.policyDigest !== digest || !/^[a-zA-Z0-9_-]{16,128}$/.test(item.requestId) ||
        !Number.isSafeInteger(item.nonce) || item.nonce < 0 || !isAddress(item.wallet) || !Number.isSafeInteger(item.expiresAt) ||
        !Number.isSafeInteger(item.cancelledAt) || item.cancelledAt < item.expiresAt || !/^0x[0-9a-f]{64}$/.test(item.dispositionActor) || /^0x0+$/.test(item.dispositionActor) ||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(item.reservation) || !/^(0|[1-9][0-9]{0,77})$/.test(item.maximumFee) ||
        item.signingSnapshot !== undefined || requests.has(item.requestId) || reservations.has(item.reservation) ||
        a?.requestId === item.requestId || a?.reservation === item.reservation) throw Error('Invalid unsigned binding.')
      requests.add(item.requestId); reservations.add(item.reservation)
    }
  }
  return value
}
/** Offline provisioning value only; this function never writes or activates storage. */
export function initialPublicPreparation(policy: ManagedFaucetPolicy) {
  return JSON.stringify({ version: 1, policyDigest: managedFaucetPolicyDigest(policy), active: null, history: [] })
}

/** Trusted operator-only preparation. No key, signer, broadcast, public API or activation.
 * A single durable lock serializes the treasury nonce. It is never expired or reset.
 * An interrupted allocation stays locked for evidence-based operator reconciliation.
 */
export function publicFaucetPreparation(policy: ManagedFaucetPolicy, store: FaucetControlStore, dependencies: {
  authorizePreparation: (requestId: string) => Promise<boolean>
  /** Must independently authenticate chain, canonical balance and matching latest/pending nonce. */
  readTreasury: () => Promise<{ chainId: number; genesisHash: string; address: string; balance: bigint; latestNonce: number; pendingNonce: number } | null>
  verifyFinality?: (requestId: string, reservation: string) => Promise<ReconciledClaim | null>
  now?: () => number
}) {
  const p = structuredClone(policy), digest = managedFaucetPolicyDigest(p), now = dependencies.now ?? Date.now
  if (p.chainId !== 4221 || p.genesisHash !== FAUCET_PUBLIC_DEFAULTS.genesisHash || p.amountBaseUnits !== FAUCET_PUBLIC_DEFAULTS.amountBaseUnits ||
    !p.maxGasPerClaim || !p.maxFeePerGasBaseUnits || !p.aggregateCapBaseUnits) throw Error('Bounded fifty GEN managed policy required.')
  const claims = managedClaims(p, store, now)
  const cas = async (old: string, next: Control) => { decodePublicPreparation(JSON.stringify(next), digest); return await store.eval(COMPARE_SETTLEMENT_JOURNAL, [PUBLIC_PREPARATION_KEY], [old, JSON.stringify(next)]) === 'stored' }
  return {
    async prepare(requestId: string): Promise<'prepared' | 'locked' | 'denied' | 'unknown'> {
      try {
        if (!/^[a-zA-Z0-9_-]{16,128}$/.test(requestId) || !await dependencies.authorizePreparation(requestId)) return 'denied'
        const raw = await store.get(PUBLIC_PREPARATION_KEY), control = decodePublicPreparation(raw, digest)
        if (control.unsignedDispositions?.some(item => item.requestId === requestId) || control.history.some(item => item.requestId === requestId) || control.history.length >= 4096) return 'locked'
        if (control.active) return 'locked'
        const publicRaw = await store.get(PUBLIC_FAUCET_LEDGER_KEY), ledger = decodePublicFaucetLedger(publicRaw)
        const claim = ledger.claims.find(c => c.id === requestId), at = now()
        if (ledger.paused || !claim || claim.status !== 'reserved' || claim.amount !== p.amountBaseUnits || ledger.policy.amountBaseUnits !== p.amountBaseUnits ||
          ledger.policy.chainId !== p.chainId || ledger.policy.genesisHash !== p.genesisHash || ledger.policy.dailyAmountBaseUnits !== p.dailyCapBaseUnits ||
          !Number.isSafeInteger(at) || at < claim.reservedAt || at - claim.reservedAt >= 300000 || at > 9999999699999) return 'denied'
        const maxGas = BigInt(p.maxGasPerClaim!), maxFeePerGas = BigInt(p.maxFeePerGasBaseUnits!), fee = maxGas * maxFeePerGas
        if (fee > BigInt(claim.maximumFee) || claim.wallet === p.treasuryAddress.toLowerCase()) return 'denied'
        const treasury = structuredClone(await dependencies.readTreasury())
        const otherExposure = ledger.claims.filter(c => c.id !== requestId && ['reserved', 'broadcast'].includes(c.status))
          .reduce((sum, c) => sum + BigInt(c.amount) + BigInt(c.maximumFee), 0n)
        if (!treasury || treasury.chainId !== p.chainId || treasury.genesisHash !== p.genesisHash || treasury.address.toLowerCase() !== p.treasuryAddress.toLowerCase() ||
          !Number.isSafeInteger(treasury.latestNonce) || treasury.latestNonce < 0 || control.history.some(item => item.nonce >= treasury.pendingNonce) || treasury.latestNonce !== treasury.pendingNonce || typeof treasury.balance !== 'bigint' ||
          treasury.balance < 0n || treasury.balance >= 2n ** 256n || treasury.balance < publicFaucetFundingRequirement(ledger.policy, BigInt(claim.maximumFee), otherExposure)) return 'denied'
        if (!await dependencies.authorizePreparation(requestId) || await store.get(PUBLIC_FAUCET_LEDGER_KEY) !== publicRaw) return 'denied'
        const active: Active = { requestId, policyDigest: digest, nonce: treasury.pendingNonce, wallet: claim.wallet, expiresAt: at + 300000,
          maximumFee: claim.maximumFee, stage: 'allocating' }
        if (!await cas(raw as string, { ...control, active })) return 'unknown'
        // No retries after this point: uncertain managed allocation must retain the lock.
        const allocated = await claims.reserve({ requestId, recipient: claim.wallet })
        if (allocated.status !== 'reserved') return 'unknown'
        const bound: Control = { ...control, active: { ...active, stage: 'bound', reservation: allocated.reservation } }
        if (!await cas(JSON.stringify({ ...control, active }), bound)) return 'unknown'
        const intent: FaucetSigningReservation = { reservation: allocated.reservation, policyDigest: digest, chainId: p.chainId, genesisHash: p.genesisHash,
          sender: p.treasuryAddress as Hex, recipient: claim.wallet as Hex, amountBaseUnits: p.amountBaseUnits, nonce: active.nonce, expiresAt: active.expiresAt, maxGas, maxFeePerGas }
        if (!await dependencies.authorizePreparation(requestId) || await store.get(PUBLIC_FAUCET_LEDGER_KEY) !== publicRaw) return 'unknown'
        if (!await claims.signingJournal({ requestId, recipient: claim.wallet }, allocated.reservation).prepare(intent)) return 'unknown'
        return await cas(JSON.stringify(bound), { ...bound, active: { ...bound.active!, stage: 'prepared' } }) ? 'prepared' : 'unknown'
      } catch { return 'unknown' }
    },
    /** Inspection only, never resumes allocation, changes a nonce or releases a lock. */
    async recovery() {
      try { return structuredClone(decodePublicPreparation(await store.get(PUBLIC_PREPARATION_KEY), digest).active) } catch { return null }
    },
    /** Clears only a conclusively terminal lock, retaining its immutable binding forever. */
    async releaseTerminal(requestId: string): Promise<'released' | 'denied' | 'unknown'> {
      try {
        if (!dependencies.verifyFinality || !await dependencies.authorizePreparation(requestId)) return 'denied'
        let raw = await store.get(PUBLIC_PREPARATION_KEY), control = decodePublicPreparation(raw, digest)
        let active = control.active
        if (!active) return control.history.some(item => item.requestId === requestId) ? 'released' : 'denied'
        if (active.requestId !== requestId || active.stage !== 'prepared' || !active.reservation || control.history.length >= 4096) return 'denied'
        const evidence = structuredClone(await dependencies.verifyFinality(requestId, active.reservation))
        if (!evidence || evidence.finalized !== true || evidence.requestDigest !== keccak256(toHex(requestId)) || evidence.reservation !== active.reservation ||
            evidence.sender.toLowerCase() !== p.treasuryAddress.toLowerCase() || evidence.recipient.toLowerCase() !== active.wallet ||
            evidence.chainId !== p.chainId || evidence.genesisHash !== p.genesisHash || evidence.amountBaseUnits !== p.amountBaseUnits ||
            !/^0x[0-9a-f]{64}$/.test(evidence.transactionHash) || !['confirmed', 'failed'].includes(evidence.outcome)) return 'denied'
        const publicRaw = await store.get(PUBLIC_FAUCET_LEDGER_KEY), ledger = decodePublicFaucetLedger(publicRaw)
        const claim = ledger.claims.find(item => item.id === requestId)
        if (!claim || claim.wallet !== active.wallet || claim.amount !== p.amountBaseUnits || claim.transactionHash !== evidence.transactionHash || claim.status !== evidence.outcome) return 'denied'
        const identity = { requestId, recipient: active.wallet }
        const journal = claims.signingJournal(identity, active.reservation)
        let signing: FaucetSigningRecord | null
        if (active.signingSnapshot) { signing = JSON.parse(active.signingSnapshot); signing!.intent.maxGas = BigInt(signing!.intent.maxGas); signing!.intent.maxFeePerGas = BigInt(signing!.intent.maxFeePerGas) }
        else signing = await journal.read(active.reservation)
        if (!signing || !['broadcast', 'broadcasting', 'unknown'].includes(signing.stage) || signing.hash !== evidence.transactionHash ||
            signing.intent.nonce !== active.nonce || signing.intent.recipient.toLowerCase() !== active.wallet ||
            signing.intent.maxGas * signing.intent.maxFeePerGas > BigInt(active.maximumFee)) return 'denied'
        const recovered = await restrictedFaucetSigner(p, { read: async () => structuredClone(signing), replace: async () => false }, {
          authorize: async () => false, signNativeTestClaim: async () => { throw Error('Read-only recovery') }, broadcastSignedClaim: async () => { throw Error('Read-only recovery') },
        }).recovery(active.reservation)
        if (recovered?.hash !== evidence.transactionHash) return 'denied'
        if (!active.signingSnapshot) {
          const snapshot = JSON.stringify(signing, (_, v) => typeof v === 'bigint' ? v.toString() : v)
          const archived = { ...control, active: { ...active, signingSnapshot: snapshot } }
          if (!await cas(raw as string, archived)) return 'unknown'
          raw = JSON.stringify(archived); control = archived; active = archived.active
        }
        await claims.reconcile(identity, null, async () => structuredClone(evidence))
        // Read back terminal state independently; duplicate reconciliation is safe only when retained facts match.
        const managedRaw = await store.get(`shipyard:managed-faucet:v1:${p.id}`)
        if (typeof managedRaw !== 'string' || managedRaw.length > 2 * 1024 * 1024) return 'unknown'
        const managed = JSON.parse(managedRaw), terminal = managed.claims?.[evidence.requestDigest]
        if (managed.policy !== digest || managed.active !== false || !terminal || terminal.status !== evidence.outcome || terminal.token !== active.reservation ||
            terminal.recipient !== active.wallet || terminal.transactionHash !== evidence.transactionHash) return 'unknown'
        const treasury = structuredClone(await dependencies.readTreasury())
        if (!treasury || treasury.chainId !== p.chainId || treasury.genesisHash !== p.genesisHash || treasury.address.toLowerCase() !== p.treasuryAddress.toLowerCase() ||
            !Number.isSafeInteger(treasury.latestNonce) || treasury.latestNonce <= active.nonce || treasury.latestNonce !== treasury.pendingNonce ||
            !await dependencies.authorizePreparation(requestId) || await store.get(PUBLIC_FAUCET_LEDGER_KEY) !== publicRaw ||
            await store.get(`shipyard:managed-faucet:v1:${p.id}`) !== managedRaw) return 'denied'
        const retained: Terminal = { ...active, reservation: evidence.reservation, transactionHash: evidence.transactionHash, outcome: evidence.outcome }
        return await cas(raw as string, { ...control, active: null, history: [...control.history, retained] }) ? 'released' : 'unknown'
      } catch { return 'unknown' }
    },
    async readSigningRecord(reservation: string): Promise<FaucetSigningRecord | null> {
      try { const control = decodePublicPreparation(await store.get(PUBLIC_PREPARATION_KEY), digest)
        const binding = control.active?.reservation === reservation ? control.active : control.history.find(item => item.reservation === reservation)
        if (!binding?.signingSnapshot) return null
        const record = JSON.parse(binding.signingSnapshot) as FaucetSigningRecord
        record.intent.maxGas = BigInt(record.intent.maxGas); record.intent.maxFeePerGas = BigInt(record.intent.maxFeePerGas)
        return record.intent.reservation === reservation ? record : null
      } catch { return null }
    },
    async readBinding(requestId: string) {
      try { const control = decodePublicPreparation(await store.get(PUBLIC_PREPARATION_KEY), digest)
        const active = control.active?.requestId === requestId ? control.active : control.history.find(item => item.requestId === requestId)
        return active?.reservation ? { requestId, reservation: active.reservation } : null
      } catch { return null }
    },
  }
}
