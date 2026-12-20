import { expect, it, vi } from 'vitest'
import { privateKeyToAccount } from 'viem/accounts'
import { parseTransaction, type Hex } from 'viem'
import { FAUCET_PUBLIC_DEFAULTS } from '@/lib/faucets/public-policy'
import { managedFaucetPolicyDigest, type ManagedFaucetPolicy } from '@/lib/faucets/managed-claims'
import { restrictedFaucetSigner, type FaucetSigningRecord, type FaucetSigningReservation } from '@/lib/faucets/restricted-signer'

// Existing public fixture identity only. Never funded, network-connected or broadcast.
const account = privateKeyToAccount(`0x${'11'.repeat(32)}`)
const amount = 50n * 10n ** 18n
function fixture() {
  const policy: ManagedFaucetPolicy = { id: 'fifty-gen-offline', version: '1', chainId: 4221,
    genesisHash: FAUCET_PUBLIC_DEFAULTS.genesisHash, treasuryAddress: account.address,
    amountBaseUnits: amount.toString(), dailyCapBaseUnits: amount.toString(), aggregateCapBaseUnits: (7n * amount).toString(),
    maxGasPerClaim: '21000', maxFeePerGasBaseUnits: '100' }
  let record: FaucetSigningRecord = { stage: 'reserved', intent: { reservation: '11111111-1111-4111-8111-111111111111',
    policyDigest: managedFaucetPolicyDigest(policy), chainId: 4221, genesisHash: policy.genesisHash,
    sender: account.address, recipient: `0x${'22'.repeat(20)}`, amountBaseUnits: amount.toString(),
    nonce: 0, expiresAt: 301000, maxGas: 21000n, maxFeePerGas: 100n } }
  const sign = vi.fn(async (intent: Readonly<FaucetSigningReservation>) => account.signTransaction({ type: 'eip1559',
    chainId: intent.chainId, nonce: intent.nonce, to: intent.recipient, value: BigInt(intent.amountBaseUnits),
    gas: intent.maxGas, maxFeePerGas: intent.maxFeePerGas, maxPriorityFeePerGas: 0n }))
  const broadcast = vi.fn(async (): Promise<Hex> => { throw Error('Offline test forbids broadcast') })
  const service = restrictedFaucetSigner(policy, { read: async () => structuredClone(record), replace: async (old, next) => {
    if (old.stage !== record.stage) return false
    record = structuredClone(next); return true
  } }, { authorize: async () => true, signNativeTestClaim: sign, broadcastSignedClaim: broadcast, now: () => 1000 })
  return { service, sign, broadcast, record: () => record, id: record.intent.reservation }
}
it('prepares exactly one complete fifty GEN transaction and retains its original hash offline', async () => {
  const f = fixture(), hash = await f.service.signOnce(f.id)
  expect(hash).toMatch(/^0x[0-9a-f]{64}$/)
  expect(f.sign).toHaveBeenCalledTimes(1)
  expect(parseTransaction(f.record().raw!).value).toBe(amount)
  expect(parseTransaction(f.record().raw!).data).toBeUndefined()
  expect(await f.service.signOnce(f.id)).toBeNull()
  expect(await f.service.recovery(f.id)).toEqual({ stage: 'signed', hash })
  expect(f.broadcast).not.toHaveBeenCalled()
})
it.each([1n * 10n ** 18n, 25n * 10n ** 18n, amount - 1n, amount + 1n])('rejects reduced, split or inflated reservation amount %s before signing', async value => {
  const f = fixture()
  f.record().intent.amountBaseUnits = value.toString()
  expect(await f.service.signOnce(f.id)).toBeNull()
  expect(f.sign).not.toHaveBeenCalled()
  expect(f.broadcast).not.toHaveBeenCalled()
})
it('rejects signer output for a smaller partial entitlement and prevents a retry', async () => {
  const f = fixture()
  f.sign.mockImplementationOnce(async intent => account.signTransaction({ type: 'eip1559', chainId: intent.chainId,
    nonce: intent.nonce, to: intent.recipient, value: 1n * 10n ** 18n, gas: 21000n, maxFeePerGas: 100n, maxPriorityFeePerGas: 0n }))
  expect(await f.service.signOnce(f.id)).toBeNull()
  expect(f.record().stage).toBe('signing')
  expect(await f.service.signOnce(f.id)).toBeNull()
  expect(f.sign).toHaveBeenCalledTimes(1)
  expect(f.broadcast).not.toHaveBeenCalled()
})
it.each([{ maxGas: 21001n }, { maxFeePerGas: 101n }])('does not relax fee ceilings for the larger entitlement', async patch => {
  const f = fixture()
  Object.assign(f.record().intent, patch)
  expect(await f.service.signOnce(f.id)).toBeNull()
  expect(f.sign).not.toHaveBeenCalled()
})
