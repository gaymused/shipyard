import 'server-only'
import { isAddress, keccak256, toHex } from 'viem'
import { managedFaucetPolicyDigest, type ClaimIdentity, type ManagedFaucetPolicy, type ReconciledClaim } from './managed-claims'
import type { FaucetSigningReservation } from './restricted-signer'

/** Private operator observations. The caller must obtain and authenticate these
 * against the already qualified chain endpoint, including canonical block
 * references and finality. Never populate this structure from public requests. */
export interface NativeClaimObservation {
  chainId: number
  genesisHash: string
  transaction: { hash: string; from: string; to: string; nonce: number; value: bigint; input: string; chainId: number; type: string; gas: bigint; maxFeePerGas: bigint; blockHash: string; blockNumber: bigint }
  receipt: { transactionHash: string; from: string; to: string; blockHash: string; blockNumber: bigint; status: 'success' | 'reverted'; gasUsed: bigint; effectiveGasPrice: bigint; contractAddress: string | null; logs: unknown[] }
  /** Account snapshots at consecutive canonical block boundaries. */
  before: { height: bigint; hash: string; senderBalance: bigint; recipientBalance: bigint; senderNonce: number }
  after: { height: bigint; hash: string; parentHash: string; transactionHashes: string[]; senderBalance: bigint; recipientBalance: bigint; senderNonce: number }
  finalizedHeight: bigint
  canonicalBlockHash: string
}

const hash = (value: unknown): value is string => typeof value === 'string' && /^0x[0-9a-f]{64}$/.test(value) && !/^0x0+$/.test(value)
const amount = (value: unknown): value is bigint => typeof value === 'bigint' && value >= 0n && value < 2n ** 256n

/** Exact settlement accounting for an isolated native-token claim. Ambiguous
 * balance changes or missing evidence leave the managed reservation locked. */
export function verifyNativeClaimReceipt(policy: ManagedFaucetPolicy, identity: ClaimIdentity,
  intent: FaucetSigningReservation, originalHash: string, observation: NativeClaimObservation): ReconciledClaim | null {
  try {
    const { chainId, genesisHash, transaction: tx, receipt, before, after, finalizedHeight, canonicalBlockHash } = observation
    const sender = policy.treasuryAddress.toLowerCase(), recipient = identity.recipient.toLowerCase()
    const payout = BigInt(policy.amountBaseUnits)
    if (chainId !== policy.chainId || genesisHash !== policy.genesisHash || intent.chainId !== chainId || intent.genesisHash !== genesisHash ||
        !isAddress(recipient) || recipient === sender || /^0x0{40}$/.test(recipient) || intent.recipient.toLowerCase() !== recipient ||
        (policy.fixedRecipient !== undefined && recipient !== policy.fixedRecipient.toLowerCase()) ||
        intent.sender.toLowerCase() !== sender || intent.policyDigest !== managedFaucetPolicyDigest(policy) || intent.amountBaseUnits !== policy.amountBaseUnits ||
        !amount(intent.maxGas) || intent.maxGas < 21000n || intent.maxGas > 100000n ||
        !amount(intent.maxFeePerGas) || intent.maxFeePerGas === 0n || intent.maxFeePerGas > 1000000000000n ||
        !/^[a-zA-Z0-9_-]{16,128}$/.test(identity.requestId) || !/^[0-9a-f-]{36}$/.test(intent.reservation) ||
        !hash(originalHash) || !hash(before.hash) || !hash(after.hash) || canonicalBlockHash !== after.hash ||
        before.hash !== after.parentHash || !amount(before.height) || !amount(after.height) || !amount(finalizedHeight) ||
        after.height !== before.height + 1n || finalizedHeight < after.height || !Array.isArray(after.transactionHashes) ||
        after.transactionHashes.filter(item => item === originalHash).length !== 1) return null
    if (tx.hash !== originalHash || tx.chainId !== chainId || tx.from.toLowerCase() !== sender || tx.to.toLowerCase() !== recipient ||
        tx.nonce !== intent.nonce || tx.value !== payout || tx.input !== '0x' || tx.type !== 'eip1559' ||
        tx.blockHash !== after.hash || tx.blockNumber !== after.height || !amount(tx.gas) || tx.gas < 21000n || tx.gas > intent.maxGas ||
        !amount(tx.maxFeePerGas) || tx.maxFeePerGas === 0n || tx.maxFeePerGas > intent.maxFeePerGas ||
        (policy.maxGasPerClaim !== undefined && intent.maxGas > BigInt(policy.maxGasPerClaim)) ||
        (policy.maxFeePerGasBaseUnits !== undefined && intent.maxFeePerGas > BigInt(policy.maxFeePerGasBaseUnits))) return null
    if (receipt.transactionHash !== originalHash || receipt.from.toLowerCase() !== sender || receipt.to.toLowerCase() !== recipient ||
        receipt.blockHash !== after.hash || receipt.blockNumber !== after.height || !['success', 'reverted'].includes(receipt.status) ||
        !amount(receipt.gasUsed) || receipt.gasUsed < 21000n || receipt.gasUsed > tx.gas || !amount(receipt.effectiveGasPrice) ||
        receipt.effectiveGasPrice > tx.maxFeePerGas || receipt.contractAddress !== null || !Array.isArray(receipt.logs) || receipt.logs.length) return null
    const transferred = receipt.status === 'success' ? payout : 0n
    const fee = receipt.gasUsed * receipt.effectiveGasPrice
    if (!Number.isSafeInteger(intent.nonce) || intent.nonce < 0 || before.senderNonce !== intent.nonce || after.senderNonce !== intent.nonce + 1 ||
        ![before.senderBalance, after.senderBalance, before.recipientBalance, after.recipientBalance].every(amount) ||
        before.senderBalance - after.senderBalance !== transferred + fee || after.recipientBalance - before.recipientBalance !== transferred) return null
    return { requestDigest: keccak256(toHex(identity.requestId)), reservation: intent.reservation, recipient, sender, chainId, genesisHash,
      amountBaseUnits: policy.amountBaseUnits, transactionHash: originalHash, finalized: true,
      outcome: transferred === payout ? 'confirmed' : 'failed' }
  } catch { return null }
}
