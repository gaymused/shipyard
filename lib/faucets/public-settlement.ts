import 'server-only'
import { managedFaucetPolicyDigest, type ManagedFaucetPolicy } from './managed-claims'
import { verifyNativeClaimReceipt, type NativeClaimObservation } from './native-claim-receipt'
import { decodePublicFaucetLedger, PUBLIC_FAUCET_LEDGER_KEY, type FaucetControlStore } from './public-reservations'
import { restrictedFaucetSigner, type FaucetSigningJournal, type FaucetSigningRecord } from './restricted-signer'

export interface PublicClaimSigningBinding {
  requestId: string
  reservation: string
}

/** Server-controlled, authenticated canonical observations only. The timestamp
 * is the stable canonical payout block time in milliseconds, not polling time. */
export interface PublicClaimCanonicalReceipt {
  observation: NativeClaimObservation
  finalizedAt: number
}

/** Read-only bridge between two durable ledgers. No signing, broadcasting,
 * journal writes, credentials or execution enablement are exposed here.
 * Bindings and signed records must be retained for restart/reconciliation;
 * missing or ambiguous evidence leaves the public reservation locked. */
export function publicFaucetSettlement(policy: ManagedFaucetPolicy, dependencies: {
  store: Pick<FaucetControlStore, 'get'>
  readBinding: (requestId: string) => Promise<PublicClaimSigningBinding | null>
  journal: Pick<FaucetSigningJournal, 'read'>
  readCanonicalReceipt: (context: Readonly<{ requestId: string; record: FaucetSigningRecord }>) => Promise<PublicClaimCanonicalReceipt | null>
  now?: () => number
}) {
  const p = structuredClone(policy), digest = managedFaucetPolicyDigest(p)
  const now = dependencies.now ?? Date.now
  const unavailable = async (): Promise<never> => { throw new Error('Read-only faucet settlement adapter.') }
  const fingerprint = (record: FaucetSigningRecord) => JSON.stringify(record, (_, value: unknown) => typeof value === 'bigint' ? `${value}n` : value)

  async function context(id: string) {
    if (!/^[a-zA-Z0-9_-]{16,128}$/.test(id)) return null
    const ledger = decodePublicFaucetLedger(await dependencies.store.get(PUBLIC_FAUCET_LEDGER_KEY))
    const claim = ledger.claims.find(item => item.id === id)
    if (!claim || ledger.policy.chainId !== p.chainId || ledger.policy.genesisHash !== p.genesisHash || claim.amount !== p.amountBaseUnits) return null
    const binding = structuredClone(await dependencies.readBinding(id))
    if (!binding || binding.requestId !== id || !/^[0-9a-f-]{36}$/.test(binding.reservation)) return null
    const record = structuredClone(await dependencies.journal.read(binding.reservation))
    if (!record || !['broadcast', 'broadcasting', 'unknown'].includes(record.stage)) return null
    const i = record.intent
    if (i.reservation !== binding.reservation || i.policyDigest !== digest || i.chainId !== p.chainId || i.genesisHash !== p.genesisHash ||
        i.sender.toLowerCase() !== p.treasuryAddress.toLowerCase() || i.recipient.toLowerCase() !== claim.wallet || i.amountBaseUnits !== claim.amount ||
        !Number.isSafeInteger(i.nonce) || i.nonce < 0 || !Number.isSafeInteger(i.expiresAt) || i.expiresAt < claim.reservedAt ||
        typeof i.maxGas !== 'bigint' || i.maxGas < 21000n || i.maxGas > 100000n ||
        typeof i.maxFeePerGas !== 'bigint' || i.maxFeePerGas <= 0n || i.maxFeePerGas > 1000000000000n ||
        i.maxGas * i.maxFeePerGas > BigInt(claim.maximumFee) ||
        (p.maxGasPerClaim !== undefined && i.maxGas > BigInt(p.maxGasPerClaim)) ||
        (p.maxFeePerGasBaseUnits !== undefined && i.maxFeePerGas > BigInt(p.maxFeePerGasBaseUnits))) return null
    const recovery = restrictedFaucetSigner(p, { read: async () => structuredClone(record), replace: unavailable }, {
      authorize: unavailable, signNativeTestClaim: unavailable, broadcastSignedClaim: unavailable,
    })
    const recovered = await recovery.recovery(binding.reservation)
    if (!recovered?.hash || recovered.hash !== record.hash || (claim.transactionHash !== undefined && claim.transactionHash !== recovered.hash)) return null
    return { id, claim, binding, record, hash: recovered.hash }
  }

  async function stable(c: NonNullable<Awaited<ReturnType<typeof context>>>) {
    const binding = await dependencies.readBinding(c.id), record = await dependencies.journal.read(c.binding.reservation)
    return binding?.requestId === c.id && binding.reservation === c.binding.reservation && record !== null && fingerprint(record) === fingerprint(c.record)
  }

  async function canonical(c: NonNullable<Awaited<ReturnType<typeof context>>>) {
    const evidence = structuredClone(await dependencies.readCanonicalReceipt(Object.freeze({ requestId: c.id, record: structuredClone(c.record) })))
    const at = now()
    if (!evidence || !Number.isSafeInteger(at) || at < 0 || !Number.isSafeInteger(evidence.finalizedAt) ||
        evidence.finalizedAt < c.claim.reservedAt || evidence.finalizedAt > at) return null
    const verified = verifyNativeClaimReceipt(p, { requestId: c.id, recipient: c.claim.wallet }, c.record.intent, c.hash, evidence.observation)
    if (!verified || !await stable(c)) return null
    return { transactionHash: c.hash, finalizedAt: evidence.finalizedAt, outcome: verified.outcome }
  }

  return {
    async verifyBroadcast(id: string, proof: unknown) {
      // Public JSON cannot supply binding, journal, transaction or finality facts.
      void proof
      try {
        const c = await context(id)
        if (!c || (c.record.stage !== 'broadcast' && !await canonical(c)) || !await stable(c)) return null
        return { wallet: c.claim.wallet, amount: c.claim.amount, transactionHash: c.hash, chainId: p.chainId, genesisHash: p.genesisHash }
      } catch { return null }
    },
    async verifySettlement(id: string, proof: unknown) {
      void proof
      try {
        const c = await context(id)
        return c && c.claim.transactionHash === c.hash ? await canonical(c) : null
      } catch { return null }
    },
  }
}
