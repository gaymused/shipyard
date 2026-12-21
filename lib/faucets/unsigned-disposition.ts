import 'server-only'
import { keccak256, toHex } from 'viem'
import { managedClaims, managedFaucetPolicyDigest, type ManagedFaucetPolicy } from './managed-claims'
import { decodePublicPreparation, PUBLIC_PREPARATION_KEY } from './public-preparation'
import { decodePublicFaucetLedger, PUBLIC_FAUCET_LEDGER_KEY, type FaucetControlStore } from './public-reservations'

/** Exact byte snapshots fence every managed signing CAS. No retries on unknown outcomes. */
export const DISPOSE_UNSIGNED_CLAIM = `
  if #KEYS ~= 3 or #ARGV ~= 6 or KEYS[1] == KEYS[2] or KEYS[1] == KEYS[3] or KEYS[2] == KEYS[3] then return 'denied' end
  for i=1,3 do if redis.call('GET', KEYS[i]) ~= ARGV[i] then return 'conflict' end end
  redis.call('MSET', KEYS[1], ARGV[4], KEYS[2], ARGV[5], KEYS[3], ARGV[6])
  return 'disposed'
`

/** Operator-only, unbound runtime primitive. Never cancels a signing or signed intent.
 * The host must support atomic three-key Lua on the same isolated Redis database. */
export function unsignedFaucetDisposition(policy: ManagedFaucetPolicy, store: FaucetControlStore, dependencies: {
  authorizeOperator: (requestId: string) => Promise<string | null>
  executionDisabled: () => Promise<boolean>
  readTreasury: () => Promise<{ chainId: number; genesisHash: string; address: string; latestNonce: number; pendingNonce: number } | null>
  now?: () => number
}) {
  const p = structuredClone(policy), digest = managedFaucetPolicyDigest(p), now = dependencies.now ?? Date.now
  const managedKey = `shipyard:managed-faucet:v1:${p.id}`
  return {
    async dispose(requestId: string): Promise<'disposed' | 'denied' | 'conflict' | 'unknown'> {
      try {
        const actor = await dependencies.authorizeOperator(requestId), at = now()
        if (!/^[a-zA-Z0-9_-]{16,128}$/.test(requestId) || !actor || !/^0x[0-9a-f]{64}$/.test(actor) || /^0x0+$/.test(actor) ||
          !Number.isSafeInteger(at) || at < 0 || at > 9999999999999 || await dependencies.executionDisabled() !== true) return 'denied'
        const keys = [PUBLIC_FAUCET_LEDGER_KEY, PUBLIC_PREPARATION_KEY, managedKey]
        const raw = await Promise.all(keys.map(key => store.get(key)))
        if (raw.some(value => typeof value !== 'string' || value.length > 2 * 1024 * 1024)) return 'denied'
        const ledger = decodePublicFaucetLedger(raw[0]), control = decodePublicPreparation(raw[1], digest), managed = JSON.parse(raw[2] as string)
        const active = control.active, claim = ledger.claims.find(item => item.id === requestId), requestDigest = keccak256(toHex(requestId))
        const allocation = managed.claims?.[requestDigest]
        if (!ledger.paused || !active || active.requestId !== requestId || active.stage !== 'prepared' || !active.reservation || active.signingSnapshot !== undefined ||
          active.expiresAt > at || !claim || claim.status !== 'reserved' || claim.wallet !== active.wallet || claim.amount !== p.amountBaseUnits ||
          claim.maximumFee !== active.maximumFee || active.expiresAt < claim.reservedAt || claim.reservedAt > at || (control.unsignedDispositions?.length ?? 0) >= 4096 ||
          ledger.policy.chainId !== p.chainId || ledger.policy.genesisHash !== p.genesisHash || ledger.policy.amountBaseUnits !== p.amountBaseUnits ||
          managed.policy !== digest || managed.journalRequired !== true || managed.active !== requestDigest ||
          !allocation || allocation.status !== 'uncertain' || allocation.token !== active.reservation || allocation.recipient !== active.wallet ||
          !Number.isSafeInteger(allocation.time) || allocation.time < claim.reservedAt || allocation.time > at ||
          allocation.transactionHash !== undefined || typeof allocation.signing !== 'string') return 'denied'
        const validated = await managedClaims(p, store, now).signingJournal({ requestId, recipient: active.wallet }, active.reservation).read(active.reservation)
        if (!validated || validated.stage !== 'reserved' || validated.raw !== undefined || validated.hash !== undefined) return 'denied'
        const signing = JSON.parse(allocation.signing), intent = signing.intent
        if (signing.stage !== 'reserved' || signing.raw !== undefined || signing.hash !== undefined || !intent || intent.reservation !== active.reservation ||
          intent.policyDigest !== digest || intent.chainId !== p.chainId || intent.genesisHash !== p.genesisHash ||
          intent.sender?.toLowerCase() !== p.treasuryAddress.toLowerCase() || intent.recipient?.toLowerCase() !== active.wallet ||
          intent.amountBaseUnits !== p.amountBaseUnits || intent.nonce !== active.nonce || intent.expiresAt !== active.expiresAt ||
          intent.maxGas !== p.maxGasPerClaim || intent.maxFeePerGas !== p.maxFeePerGasBaseUnits ||
          BigInt(intent.maxGas) * BigInt(intent.maxFeePerGas) > BigInt(active.maximumFee)) return 'denied'
        const treasury = await dependencies.readTreasury(), checkedAt = now()
        if (!treasury || treasury.chainId !== p.chainId || treasury.genesisHash !== p.genesisHash || treasury.address.toLowerCase() !== p.treasuryAddress.toLowerCase() ||
          treasury.latestNonce !== active.nonce || treasury.pendingNonce !== active.nonce ||
          await dependencies.authorizeOperator(requestId) !== actor || await dependencies.executionDisabled() !== true || (!Number.isSafeInteger(checkedAt) || checkedAt < at || checkedAt - at > 30000)) return 'denied'
        claim.status = 'cancelled-unsigned'; claim.cancelledAt = at; claim.dispositionActor = actor
        control.unsignedDispositions = [...(control.unsignedDispositions ?? []), { ...active, reservation: active.reservation, cancelledAt: at, dispositionActor: actor }]
        control.active = null
        allocation.status = 'cancelled-unsigned'; allocation.cancelledAt = at; allocation.dispositionActor = actor
        // Keep lifetime count, original days, identity cooldown and immutable reserved signing record.
        managed.active = false
        const next = [JSON.stringify(ledger), JSON.stringify(control), JSON.stringify(managed)]
        decodePublicFaucetLedger(next[0]); decodePublicPreparation(next[1], digest)
        const result = await store.eval(DISPOSE_UNSIGNED_CLAIM, keys, [...raw as string[], ...next])
        return result === 'disposed' ? 'disposed' : result === 'conflict' ? 'conflict' : 'unknown'
      } catch { return 'unknown' }
    },
  }
}
