import { describe, expect, it } from 'vitest'
import { managedFaucetPolicyDigest, type ManagedFaucetPolicy } from '@/lib/faucets/managed-claims'
import type { FaucetSigningReservation } from '@/lib/faucets/restricted-signer'
import { verifyNativeClaimReceipt, type NativeClaimObservation } from '@/lib/faucets/native-claim-receipt'

const sender = `0x${'1'.repeat(40)}` as const
const recipient = `0x${'2'.repeat(40)}` as const
const genesisHash = `0x${'3'.repeat(64)}`
const originalHash = `0x${'4'.repeat(64)}`
const beforeHash = `0x${'5'.repeat(64)}`
const afterHash = `0x${'6'.repeat(64)}`
const payout = 1000000000000000n
const fee = 21000n * 10000000n
const policy: ManagedFaucetPolicy = {
  id: 'owner-funded-canary', version: '1', chainId: 4221, genesisHash, treasuryAddress: sender,
  amountBaseUnits: String(payout), dailyCapBaseUnits: String(payout), aggregateCapBaseUnits: String(payout),
  maxGasPerClaim: '25200', maxFeePerGasBaseUnits: '20000000', fixedRecipient: recipient
}
const identity = { requestId: 'synthetic-native-claim', recipient }
const intent: FaucetSigningReservation = { reservation: '11111111-1111-1111-1111-111111111111', policyDigest: managedFaucetPolicyDigest(policy),
  chainId: 4221, genesisHash, sender, recipient, amountBaseUnits: String(payout), nonce: 3,
  expiresAt: 100000, maxGas: 25200n, maxFeePerGas: 20000000n }

function observe(success = true): NativeClaimObservation {
  return {
    chainId: 4221, genesisHash, finalizedHeight: 12n, canonicalBlockHash: afterHash,
    transaction: { hash: originalHash, from: sender, to: recipient, nonce: 3, value: payout, input: '0x', chainId: 4221,
      type: 'eip1559', gas: 25200n, maxFeePerGas: 20000000n, blockHash: afterHash, blockNumber: 11n },
    receipt: { transactionHash: originalHash, from: sender, to: recipient, blockHash: afterHash, blockNumber: 11n,
      status: success ? 'success' : 'reverted', gasUsed: 21000n, effectiveGasPrice: 10000000n, contractAddress: null, logs: [] },
    before: { height: 10n, hash: beforeHash, senderBalance: 10000000000000000n, recipientBalance: 0n, senderNonce: 3 },
    after: { height: 11n, hash: afterHash, parentHash: beforeHash, transactionHashes: [originalHash], senderBalance: 10000000000000000n - fee - (success ? payout : 0n),
      recipientBalance: success ? payout : 0n, senderNonce: 4 },
  }
}

describe('managed native faucet settlement accounting', () => {
  it('returns exact finalized reconciliation evidence for a confirmed transfer', () => {
    expect(verifyNativeClaimReceipt(policy, identity, intent, originalHash, observe())).toMatchObject({
      transactionHash: originalHash, reservation: intent.reservation, outcome: 'confirmed', finalized: true, amountBaseUnits: String(payout)
    })
  })
  it('recognizes a reverted transfer only with fee-only debit and unchanged recipient', () => {
    expect(verifyNativeClaimReceipt(policy, identity, intent, originalHash, observe(false))).toMatchObject({ outcome: 'failed' })
    const forged = observe(false)
    forged.after.recipientBalance = payout
    expect(verifyNativeClaimReceipt(policy, identity, intent, originalHash, forged)).toBeNull()
  })
  it('rejects a coherent receipt for a beneficiary outside the policy', () => {
    const candidate = observe()
    const foreign = `0x${'7'.repeat(40)}` as const
    candidate.transaction.to = foreign
    candidate.receipt.to = foreign
    expect(verifyNativeClaimReceipt(policy, { ...identity, recipient: foreign }, { ...intent, recipient: foreign }, originalHash, candidate)).toBeNull()
  })
  it.each([
    (o: NativeClaimObservation) => { o.chainId = 1 },
    (o: NativeClaimObservation) => { o.finalizedHeight = 10n },
    (o: NativeClaimObservation) => { o.canonicalBlockHash = originalHash },
    (o: NativeClaimObservation) => { o.after.parentHash = originalHash },
    (o: NativeClaimObservation) => { o.after.transactionHashes = [afterHash] },
    (o: NativeClaimObservation) => { o.transaction.hash = afterHash },
    (o: NativeClaimObservation) => { o.transaction.input = '0x1234' },
    (o: NativeClaimObservation) => { o.receipt.effectiveGasPrice = 20000001n },
    (o: NativeClaimObservation) => { o.receipt.gasUsed = 25201n },
    (o: NativeClaimObservation) => { o.after.senderBalance -= 1n },
    (o: NativeClaimObservation) => { o.after.recipientBalance += 1n },
    (o: NativeClaimObservation) => { o.after.senderNonce = 5 },
  ])('rejects inconsistent chain, transaction, finality, fee or balance evidence', mutate => {
    const candidate = observe()
    mutate(candidate)
    expect(verifyNativeClaimReceipt(policy, identity, intent, originalHash, candidate)).toBeNull()
  })
})
