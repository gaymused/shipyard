import { describe, expect, it, vi } from 'vitest'
import { keccak256, type Hex } from 'viem'
import { managedFaucetPolicyDigest, type ManagedFaucetPolicy } from '@/lib/faucets/managed-claims'
import type { NativeClaimObservation } from '@/lib/faucets/native-claim-receipt'
import { FAUCET_PUBLIC_DEFAULTS } from '@/lib/faucets/public-policy'
import { publicFaucetReservations, type PublicFaucetLedger } from '@/lib/faucets/public-reservations'
import { publicFaucetSettlement, type PublicClaimSigningBinding } from '@/lib/faucets/public-settlement'
import type { FaucetSigningRecord } from '@/lib/faucets/restricted-signer'

// Static, public synthetic signature. No signer or network is used by this test.
const raw = '0x02f86482107d0380648252089422222222222222222222222222222222222222220180c001a0976e7c2ed73149a76236c562c20672fe651f6a7b361045c256d54277e0e48f35a043bffb25d0a53758e2147754c446bc4b00844bf88425b66eb7f013d50fcf3b95' as Hex
const sender = '0x19E7E376E7C213B7E7e7e46cc70A5dD086DAff2A' as const
const recipient = `0x${'22'.repeat(20)}` as const
const originalHash = keccak256(raw), genesisHash = FAUCET_PUBLIC_DEFAULTS.genesisHash
const requestId = 'public-claim-fixture-001', reservation = '11111111-1111-4111-8111-111111111111'
const beforeHash = `0x${'55'.repeat(32)}`, afterHash = `0x${'66'.repeat(32)}`
const policy: ManagedFaucetPolicy = { id: 'public-fixture', version: '1', chainId: 4221, genesisHash,
  treasuryAddress: sender, amountBaseUnits: '1', dailyCapBaseUnits: '10', aggregateCapBaseUnits: '70',
  maxGasPerClaim: '21000', maxFeePerGasBaseUnits: '100', fixedRecipient: recipient }

function fixture(success = true) {
  const ledger: PublicFaucetLedger = { version: 1, paused: true,
    policy: { ...FAUCET_PUBLIC_DEFAULTS, amountBaseUnits: '1', dailyAmountBaseUnits: '10', weeklyAmountBaseUnits: '70' },
    claims: [{ id: requestId, accountDigest: `0x${'77'.repeat(32)}`, wallet: recipient, reservedAt: 1000, amount: '1',
      maximumFee: '2100000', status: 'reserved' }], audit: [] }
  let persisted = JSON.stringify(ledger)
  const store = { get: vi.fn(async () => persisted), eval: vi.fn(async (_script: string, _keys: string[], args: string[]) => {
    if (persisted !== args[0]) return 'conflict'
    persisted = args[1]; return 'stored'
  }) }
  let binding: PublicClaimSigningBinding | null = { requestId, reservation }
  let record: FaucetSigningRecord | null = { stage: 'broadcast', raw, hash: originalHash,
    intent: { reservation, policyDigest: managedFaucetPolicyDigest(policy), chainId: 4221, genesisHash,
      sender, recipient, amountBaseUnits: '1', nonce: 3, expiresAt: 2000, maxGas: 21000n, maxFeePerGas: 100n } }
  const fee = 21000n * 50n
  const observation: NativeClaimObservation = {
    chainId: 4221, genesisHash, finalizedHeight: 12n, canonicalBlockHash: afterHash,
    transaction: { hash: originalHash, from: sender, to: recipient, nonce: 3, value: 1n, input: '0x', chainId: 4221,
      type: 'eip1559', gas: 21000n, maxFeePerGas: 100n, blockHash: afterHash, blockNumber: 11n },
    receipt: { transactionHash: originalHash, from: sender, to: recipient, blockHash: afterHash, blockNumber: 11n,
      status: success ? 'success' : 'reverted', gasUsed: 21000n, effectiveGasPrice: 50n, contractAddress: null, logs: [] },
    before: { height: 10n, hash: beforeHash, senderBalance: 10000000n, recipientBalance: 0n, senderNonce: 3 },
    after: { height: 11n, hash: afterHash, parentHash: beforeHash, transactionHashes: [originalHash],
      senderBalance: 10000000n - fee - (success ? 1n : 0n), recipientBalance: success ? 1n : 0n, senderNonce: 4 },
  }
  const canonical = { observation, finalizedAt: 9000 }
  const readCanonicalReceipt = vi.fn(async () => structuredClone(canonical))
  const readBinding = vi.fn(async () => structuredClone(binding))
  const journal = { read: vi.fn(async () => structuredClone(record)) }
  const create = () => publicFaucetSettlement(policy, { store, readBinding, journal, readCanonicalReceipt, now: () => 10000 })
  const service = (adapter = create()) => publicFaucetReservations(store, { authorizeApplicant: async () => null,
    authorizeOperator: async () => null, executionQualified: async () => false, ...adapter, now: () => 10000 })
  return { create, service, store, journal, readBinding, readCanonicalReceipt, canonical, observation,
    record: () => record!, setRecord: (value: FaucetSigningRecord | null) => { record = value },
    binding: (value: PublicClaimSigningBinding | null) => { binding = value },
    ledger: () => JSON.parse(persisted) as PublicFaucetLedger,
    updateLedger: (update: (value: PublicFaucetLedger) => void) => { const value = JSON.parse(persisted); update(value); persisted = JSON.stringify(value) } }
}

describe('public faucet read-only signer and canonical settlement bridge', () => {
  it('reconciles the original hash across adapter and service restarts while execution is disabled', async () => {
    const f = fixture()
    expect(await f.service().recordBroadcast(requestId, { transactionHash: afterHash })).toBe(true)
    expect(f.ledger().claims[0]).toMatchObject({ status: 'broadcast', transactionHash: originalHash })
    expect(await f.service().reconcile(requestId, { finalizedAt: 0, recipient: sender })).toBe(true)
    expect(f.ledger().claims[0]).toMatchObject({ status: 'confirmed', transactionHash: originalHash, finalizedAt: 9000 })
    expect(await f.service().reconcile(requestId, null)).toBe(true)
    expect(f.ledger().claims).toHaveLength(1)
    expect(f.store.eval).toHaveBeenCalledTimes(2)
  })
  it('requires authenticated canonical inclusion to recover an ambiguous broadcast', async () => {
    const f = fixture(); f.record().stage = 'unknown'
    f.observation.finalizedHeight = 10n
    expect(await f.create().verifyBroadcast(requestId, null)).toBeNull()
    f.observation.finalizedHeight = 12n
    expect(await f.service().recordBroadcast(requestId, null)).toBe(true)
    expect(await f.service().reconcile(requestId, null)).toBe(true)
  })
  it('settles a proven reverted transaction without reporting a recipient payout', async () => {
    const f = fixture(false)
    expect(await f.service().recordBroadcast(requestId, null)).toBe(true)
    expect(await f.service().reconcile(requestId, null)).toBe(true)
    expect(f.ledger().claims[0]).toMatchObject({ status: 'failed', transactionHash: originalHash })
  })
  it.each(['reserved', 'signing', 'signed'] as const)('rejects %s signing records', async stage => {
    const f = fixture(); f.record().stage = stage
    expect(await f.create().verifyBroadcast(requestId, null)).toBeNull()
  })
  it.each([
    (r: FaucetSigningRecord) => { r.intent.chainId = 1 },
    (r: FaucetSigningRecord) => { r.intent.genesisHash = beforeHash },
    (r: FaucetSigningRecord) => { r.intent.recipient = sender },
    (r: FaucetSigningRecord) => { r.intent.sender = recipient },
    (r: FaucetSigningRecord) => { r.intent.amountBaseUnits = '2' },
    (r: FaucetSigningRecord) => { r.intent.reservation = '22222222-2222-4222-8222-222222222222' },
    (r: FaucetSigningRecord) => { r.intent.policyDigest = afterHash },
    (r: FaucetSigningRecord) => { r.intent.nonce = 4 },
    (r: FaucetSigningRecord) => { r.intent.maxFeePerGas = 101n },
    (r: FaucetSigningRecord) => { r.intent.maxGas = 21001n },
    (r: FaucetSigningRecord) => { r.hash = afterHash as Hex },
    (r: FaucetSigningRecord) => { r.raw = '0x02' },
  ])('rejects mismatched signed identity, reservation, policy, fee or bytes', async mutate => {
    const f = fixture(); mutate(f.record())
    expect(await f.create().verifyBroadcast(requestId, null)).toBeNull()
    expect(f.store.eval).not.toHaveBeenCalled()
  })
  it('rejects a different request binding and an understated reserved fee', async () => {
    const f = fixture(); f.binding({ requestId: 'different-request-001', reservation })
    expect(await f.create().verifyBroadcast(requestId, null)).toBeNull()
    f.binding({ requestId, reservation }); f.updateLedger(l => { l.claims[0].maximumFee = '2099999' })
    expect(await f.create().verifyBroadcast(requestId, null)).toBeNull()
  })
  it('never replaces an already recorded original hash', async () => {
    const f = fixture(); f.updateLedger(l => { l.claims[0].status = 'broadcast'; l.claims[0].transactionHash = afterHash })
    expect(await f.create().verifyBroadcast(requestId, null)).toBeNull()
    expect(await f.create().verifySettlement(requestId, null)).toBeNull()
  })
  it.each([
    (o: NativeClaimObservation) => { o.finalizedHeight = 10n },
    (o: NativeClaimObservation) => { o.canonicalBlockHash = beforeHash },
    (o: NativeClaimObservation) => { o.after.recipientBalance = 2n },
    (o: NativeClaimObservation) => { o.receipt.effectiveGasPrice = 101n },
    (o: NativeClaimObservation) => { o.transaction.input = '0x1234' },
    (o: NativeClaimObservation) => { o.after.transactionHashes = [] },
  ])('rejects unfinalized, noncanonical or inconsistent native accounting', async mutate => {
    const f = fixture(); expect(await f.service().recordBroadcast(requestId, null)).toBe(true)
    mutate(f.observation)
    expect(await f.service().reconcile(requestId, null)).toBe(false)
    expect(f.ledger().claims[0].status).toBe('broadcast')
  })
  it('rejects future and pre-reservation timestamps', async () => {
    const f = fixture(); expect(await f.service().recordBroadcast(requestId, null)).toBe(true)
    for (const timestamp of [10001, 999, NaN]) {
      f.canonical.finalizedAt = timestamp
      expect(await f.service().reconcile(requestId, null)).toBe(false)
    }
  })
  it('fails closed on missing journals and storage or canonical reader failures', async () => {
    const f = fixture(); expect(await f.service().recordBroadcast(requestId, null)).toBe(true)
    f.journal.read.mockRejectedValueOnce(new Error('storage unavailable'))
    expect(await f.service().reconcile(requestId, null)).toBe(false)
    f.readCanonicalReceipt.mockRejectedValueOnce(new Error('provider disagreement'))
    expect(await f.service().reconcile(requestId, null)).toBe(false)
    f.setRecord(null)
    expect(await f.service().reconcile(requestId, { observation: f.observation })).toBe(false)
  })
  it('rejects a signing journal or request binding changed during verification', async () => {
    const f = fixture(); expect(await f.service().recordBroadcast(requestId, null)).toBe(true)
    f.readCanonicalReceipt.mockImplementationOnce(async () => { f.record().intent.nonce = 4; return f.canonical })
    expect(await f.service().reconcile(requestId, null)).toBe(false)
    f.record().intent.nonce = 3
    f.readCanonicalReceipt.mockImplementationOnce(async () => { f.binding(null); return f.canonical })
    expect(await f.service().reconcile(requestId, null)).toBe(false)
  })
})
