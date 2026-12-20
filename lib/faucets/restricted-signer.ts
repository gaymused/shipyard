import 'server-only'
import { fromRlp, isAddress, keccak256, parseTransaction, recoverTransactionAddress, toRlp, type Hex, type TransactionSerializedEIP1559 } from 'viem'
import { managedFaucetPolicyDigest, type ManagedFaucetPolicy } from './managed-claims'

/** Local integration contract only. No runtime key binding or payment endpoint. */
export interface FaucetSigningReservation {
  reservation: string
  policyDigest: string
  chainId: number
  genesisHash: string
  sender: Hex
  recipient: Hex
  amountBaseUnits: string
  nonce: number
  expiresAt: number
  maxGas: bigint
  maxFeePerGas: bigint
}
export interface FaucetSigningRecord {
  intent: FaucetSigningReservation
  stage: 'reserved' | 'signing' | 'signed' | 'broadcasting' | 'broadcast' | 'unknown'
  raw?: Hex
  hash?: Hex
}
export interface FaucetSigningJournal {
  /** Durable, serialized source tied to the managed claim's active reservation. */
  read(reservation: string): Promise<FaucetSigningRecord | null>
  /** Atomic compare and replace; ambiguous errors must never cause retries. */
  replace(expected: FaucetSigningRecord, next: FaucetSigningRecord): Promise<boolean>
}
export function restrictedFaucetSigner(policy: ManagedFaucetPolicy, journal: FaucetSigningJournal, adapter: {
  authorize: (intent: Readonly<FaucetSigningReservation>) => Promise<boolean>
  signNativeTestClaim: (intent: Readonly<FaucetSigningReservation>) => Promise<Hex>
  broadcastSignedClaim: (raw: Hex) => Promise<Hex>
  now?: () => number
}) {
  const p = structuredClone(policy), now = adapter.now ?? Date.now
  const policyDigest = managedFaucetPolicyDigest(p)
  function matchesPolicy(i: FaucetSigningReservation) {
    return i.policyDigest === policyDigest && i.chainId === p.chainId && i.genesisHash === p.genesisHash &&
      i.sender.toLowerCase() === p.treasuryAddress.toLowerCase() && i.amountBaseUnits === p.amountBaseUnits &&
      (p.fixedRecipient === undefined || i.recipient.toLowerCase() === p.fixedRecipient.toLowerCase())
  }
  function eligible(i: FaucetSigningReservation) {
    const time = now()
    return Number.isSafeInteger(time) && Number.isSafeInteger(i.expiresAt) && i.expiresAt > time && i.expiresAt - time <= 300000 &&
      /^[0-9a-f-]{36}$/.test(i.reservation) && matchesPolicy(i) && isAddress(i.recipient) && !/^0x0{40}$/i.test(i.recipient) &&
      Number.isSafeInteger(i.nonce) && i.nonce >= 0 &&
      typeof i.maxGas === 'bigint' && i.maxGas >= 21000n && i.maxGas <= 100000n &&
      typeof i.maxFeePerGas === 'bigint' && i.maxFeePerGas > 0n && i.maxFeePerGas <= 1000000000000n &&
      (p.maxGasPerClaim === undefined || i.maxGas <= BigInt(p.maxGasPerClaim)) &&
      (p.maxFeePerGasBaseUnits === undefined || i.maxFeePerGas <= BigInt(p.maxFeePerGasBaseUnits))
  }
  async function validateRaw(raw: Hex, i: FaucetSigningReservation) {
    if (typeof raw !== 'string' || !/^0x[0-9a-fA-F]+$/.test(raw) || raw.length > 4096) throw new Error('Invalid signed claim.')
    const tx = parseTransaction(raw)
    if (!raw.startsWith('0x02')) throw new Error('Invalid signed claim type.')
    const payload: Hex = `0x${raw.slice(4)}`
    const fields = fromRlp(payload)
    if (!Array.isArray(fields) || fields.length !== 12 || fields.some((field, index) => index !== 8 && typeof field !== 'string') ||
      fields[7] !== '0x' || !Array.isArray(fields[8]) || fields[8].length !== 0 ||
      toRlp(fields) !== payload.toLowerCase()) throw new Error('Invalid signed claim encoding.')
    // Viem omits the decoded property for canonical RLP integer zero.
    const priorityFee = tx.type === 'eip1559' ? tx.maxPriorityFeePerGas ?? (fields[2] === '0x' ? 0n : undefined) : undefined
    if (tx.type !== 'eip1559' || tx.chainId !== i.chainId || tx.nonce !== i.nonce ||
      tx.to?.toLowerCase() !== i.recipient.toLowerCase() || tx.value !== BigInt(i.amountBaseUnits) ||
      (tx.data !== undefined && tx.data !== '0x') || !tx.gas || tx.gas > i.maxGas || tx.gas < 21000n ||
      !tx.maxFeePerGas || tx.maxFeePerGas > i.maxFeePerGas || priorityFee === undefined ||
      priorityFee > tx.maxFeePerGas || (tx.accessList?.length ?? 0) !== 0 ||
      (await recoverTransactionAddress({ serializedTransaction: raw as TransactionSerializedEIP1559 })).toLowerCase() !== i.sender.toLowerCase()) throw new Error('Signed claim violates policy.')
    return keccak256(raw)
  }
  return {
    async signOnce(reservation: string): Promise<Hex | null> {
      try {
        const record = structuredClone(await journal.read(reservation))
        if (!record || record.intent.reservation !== reservation || record.stage !== 'reserved' || record.raw || record.hash || !eligible(record.intent)) return null
        const intent = Object.freeze(structuredClone(record.intent))
        if (await adapter.authorize(intent) !== true) return null
        const signing: FaucetSigningRecord = { intent: structuredClone(intent), stage: 'signing' }
        if (await journal.replace(record, signing) !== true) return null
        // Never retry a signing/unknown record, even if the signer throws.
        if (await adapter.authorize(intent) !== true || !eligible(intent)) return null
        const raw = await adapter.signNativeTestClaim(intent), hash = await validateRaw(raw, intent)
        return await journal.replace(signing, { intent: structuredClone(intent), stage: 'signed', raw, hash }) === true ? hash : null
      } catch { return null }
    },
    async broadcastOnce(reservation: string): Promise<Hex | null> {
      try {
        const record = structuredClone(await journal.read(reservation))
        if (!record || record.intent.reservation !== reservation || record.stage !== 'signed' || !record.raw || !record.hash || !eligible(record.intent)) return null
        const intent = Object.freeze(structuredClone(record.intent))
        if (await validateRaw(record.raw, intent) !== record.hash || await adapter.authorize(intent) !== true) return null
        const broadcasting: FaucetSigningRecord = { ...record, stage: 'broadcasting' }
        if (await journal.replace(record, broadcasting) !== true) return null
        if (await adapter.authorize(intent) !== true || !eligible(intent)) return null
        const reported = await adapter.broadcastSignedClaim(record.raw)
        if (reported !== record.hash) return null
        return await journal.replace(broadcasting, { ...broadcasting, stage: 'broadcast' }) === true ? record.hash : null
      } catch { return null }
    },
    /** Recovery inspects the persisted original hash; it never signs or resends. */
    async recovery(reservation: string): Promise<{ stage: FaucetSigningRecord['stage']; hash: Hex | null } | null> {
      try {
        const record = structuredClone(await journal.read(reservation))
        if (!record || record.intent.reservation !== reservation || !matchesPolicy(record.intent)) return null
        return { stage: record.stage, hash: record.raw && record.hash && await validateRaw(record.raw, record.intent) === record.hash ? record.hash : null }
      } catch { return null }
    }
  }
}
