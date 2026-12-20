import { expect, it, vi } from 'vitest'
import { privateKeyToAccount } from 'viem/accounts'
import { fromRlp, keccak256, toRlp, type Hex } from 'viem'
import { restrictedFaucetSigner, type FaucetSigningRecord, type FaucetSigningReservation } from '@/lib/faucets/restricted-signer'
import { managedFaucetPolicyDigest, type ManagedFaucetPolicy } from '@/lib/faucets/managed-claims'

// Public test fixture only; never funded or connected to a network.
const account = privateKeyToAccount(`0x${'11'.repeat(32)}`)
const policy = { id: 'fixture', version: '1', chainId: 4221, genesisHash: `0x${'33'.repeat(32)}`, treasuryAddress: account.address, amountBaseUnits: '1', dailyCapBaseUnits: '10' }
function fixture(selectedPolicy: ManagedFaucetPolicy = policy) {
  let state: FaucetSigningRecord = { stage: 'reserved', intent: { reservation: '00000000-0000-4000-8000-000000000001', policyDigest: managedFaucetPolicyDigest(selectedPolicy), chainId: 4221, genesisHash: policy.genesisHash,
    sender: account.address, recipient: `0x${'22'.repeat(20)}`, amountBaseUnits: '1', nonce: 0, expiresAt: 301000, maxGas: 21000n, maxFeePerGas: 100n } }
  const authorize = vi.fn(async () => true)
  const signNativeTestClaim = vi.fn(async (i: typeof state.intent) => account.signTransaction({ type: 'eip1559', chainId: i.chainId, nonce: i.nonce, to: i.recipient, value: BigInt(i.amountBaseUnits), gas: 21000n, maxFeePerGas: 100n, maxPriorityFeePerGas: 1n }))
  const broadcastSignedClaim = vi.fn(async (raw: `0x${string}`) => keccak256(raw))
  const journal = { read: async () => structuredClone(state), replace: async (previous: FaucetSigningRecord, next: FaucetSigningRecord) => {
    if (previous.stage !== state.stage) return false
    state = structuredClone(next); return true
  } }
  const service = restrictedFaucetSigner(selectedPolicy, journal, { authorize, signNativeTestClaim, broadcastSignedClaim, now: () => 1000 })
  return { service, authorize, signNativeTestClaim, broadcastSignedClaim, journal, state: () => state, id: state.intent.reservation }
}
it('enforces the exact trial gas and price ceilings before asking the signer', async () => {
  const boundedPolicy = { ...policy, aggregateCapBaseUnits: '1', maxGasPerClaim: '21000', maxFeePerGasBaseUnits: '100' }
  const eligible = fixture(boundedPolicy)
  expect(await eligible.service.signOnce(eligible.id)).toMatch(/^0x[0-9a-f]{64}$/)
  for (const excess of [{ maxGas: 21001n }, { maxFeePerGas: 101n }]) {
    const f = fixture(boundedPolicy)
    Object.assign(f.state().intent, excess)
    expect(await f.service.signOnce(f.id)).toBeNull()
    expect(f.authorize).not.toHaveBeenCalled()
    expect(f.signNativeTestClaim).not.toHaveBeenCalled()
  }
})
it('enforces the trial beneficiary even when an injected journal points elsewhere', async () => {
  const f = fixture({ ...policy, aggregateCapBaseUnits: '1', maxGasPerClaim: '21000', maxFeePerGasBaseUnits: '100', fixedRecipient: `0x${'33'.repeat(20)}` })
  expect(await f.service.signOnce(f.id)).toBeNull()
  expect(f.authorize).not.toHaveBeenCalled()
  expect(f.signNativeTestClaim).not.toHaveBeenCalled()
})
it.each([{...policy, id: 'other-faucet'}, {...policy, dailyCapBaseUnits: '11'}])(
  'does not use a reservation under a different allocation policy', async foreignPolicy => {
    const f = fixture()
    const foreign = restrictedFaucetSigner(foreignPolicy, f.journal, { authorize: f.authorize,
      signNativeTestClaim: f.signNativeTestClaim, broadcastSignedClaim: f.broadcastSignedClaim, now: () => 1000 })
    expect(await foreign.signOnce(f.id)).toBeNull()
    expect(f.authorize).not.toHaveBeenCalled()
    const original = await f.service.signOnce(f.id)
    expect(original).toMatch(/^0x[0-9a-f]{64}$/)
    expect(await foreign.broadcastOnce(f.id)).toBeNull()
    expect(await foreign.recovery(f.id)).toBeNull()
    expect(await f.service.recovery(f.id)).toEqual({ stage: 'signed', hash: original })
    expect(f.broadcastSignedClaim).not.toHaveBeenCalled()
  })
it('journals original signed hash before broadcast and forbids repeated signing or broadcast', async () => {
  const f = fixture(), hash = await f.service.signOnce(f.id)
  expect(hash).toMatch(/^0x[0-9a-f]{64}$/)
  expect(f.state().stage).toBe('signed')
  expect(await f.service.signOnce(f.id)).toBeNull()
  expect(await f.service.broadcastOnce(f.id)).toBe(hash)
  expect(await f.service.broadcastOnce(f.id)).toBeNull()
  expect(await f.service.recovery(f.id)).toEqual({ stage: 'broadcast', hash })
  expect(f.signNativeTestClaim).toHaveBeenCalledTimes(1)
  expect(f.broadcastSignedClaim).toHaveBeenCalledTimes(1)
})
it('accepts canonical zero priority fee and rejects malformed priority fee encoding', async () => {
  const f = fixture()
  const signZeroPriority = (i: FaucetSigningReservation) => account.signTransaction({ type: 'eip1559', chainId: i.chainId, nonce: i.nonce, to: i.recipient, value: BigInt(i.amountBaseUnits), gas: 21000n, maxFeePerGas: 100n, maxPriorityFeePerGas: 0n })
  f.signNativeTestClaim.mockImplementationOnce(signZeroPriority)
  const hash = await f.service.signOnce(f.id)
  expect(hash).toMatch(/^0x[0-9a-f]{64}$/)
  expect(await f.service.broadcastOnce(f.id)).toBe(hash)
  for (const [index, field] of [[2, []], [7, []], [8, '0x']] as const) {
    const malformed = fixture()
    malformed.signNativeTestClaim.mockImplementationOnce(async i => {
      const raw = await signZeroPriority(i)
      const fields = fromRlp(`0x${raw.slice(4)}`)
      if (!Array.isArray(fields)) throw new Error('Expected signed transaction list')
      fields[index] = typeof field === 'string' ? field : []
      return `0x02${toRlp(fields).slice(2)}` as Hex
    })
    expect(await malformed.service.signOnce(malformed.id)).toBeNull()
    expect(malformed.state().stage).toBe('signing')
    expect(malformed.broadcastSignedClaim).not.toHaveBeenCalled()
  }
})
it('does not report recovery for a mislabeled journal record', async () => {
  const f = fixture()
  expect(await f.service.signOnce(f.id)).toMatch(/^0x[0-9a-f]{64}$/)
  f.state().intent.genesisHash = '0x' + '44'.repeat(32)
  expect(await f.service.recovery(f.id)).toBeNull()
})
it('retains original hash after ambiguous broadcast and recovery never resends', async () => {
  const f = fixture(), hash = await f.service.signOnce(f.id)
  f.broadcastSignedClaim.mockRejectedValueOnce(new Error('timeout after possible send'))
  expect(await f.service.broadcastOnce(f.id)).toBeNull()
  expect(await f.service.broadcastOnce(f.id)).toBeNull()
  expect(await f.service.recovery(f.id)).toEqual({ stage: 'broadcasting', hash })
  expect(f.broadcastSignedClaim).toHaveBeenCalledTimes(1)
})
it('holds uncertain signing without retry and fails closed on pause', async () => {
  const f = fixture()
  f.signNativeTestClaim.mockRejectedValueOnce(new Error('signer crash'))
  expect(await f.service.signOnce(f.id)).toBeNull()
  expect(await f.service.signOnce(f.id)).toBeNull()
  expect(f.signNativeTestClaim).toHaveBeenCalledTimes(1)
  const paused = fixture(); paused.authorize.mockResolvedValue(false)
  expect(await paused.service.signOnce(paused.id)).toBeNull()
  expect(paused.signNativeTestClaim).not.toHaveBeenCalled()
})
it('rejects wrong recipient signed output before persisting a usable signature', async () => {
  const f = fixture()
  f.signNativeTestClaim.mockImplementationOnce(async i => account.signTransaction({ type: 'eip1559', chainId: i.chainId, nonce: i.nonce, to: account.address, value: 1n, gas: 21000n, maxFeePerGas: 100n, maxPriorityFeePerGas: 1n }))
  expect(await f.service.signOnce(f.id)).toBeNull()
  expect(f.state().stage).toBe('signing')
  expect(f.broadcastSignedClaim).not.toHaveBeenCalled()
})
it('rejects Mainnet policy and altered reservation identity', async () => {
  const f = fixture()
  expect(() => restrictedFaucetSigner({ ...policy, chainId: 42424242 }, f.journal, { authorize: f.authorize, signNativeTestClaim: f.signNativeTestClaim, broadcastSignedClaim: f.broadcastSignedClaim })).toThrow()
  expect(await f.service.signOnce('00000000-0000-4000-8000-000000000002')).toBeNull()
})
it('requires explicit durable CAS success before signing or broadcasting', async () => {
  for (const malformed of ['conflict', 'false', {}, 1, undefined]) {
    const unsigned = fixture()
    unsigned.journal.replace = async () => malformed as unknown as boolean
    expect(await unsigned.service.signOnce(unsigned.id)).toBeNull()
    expect(unsigned.signNativeTestClaim).not.toHaveBeenCalled()
    const signed = fixture()
    expect(await signed.service.signOnce(signed.id)).toMatch(/^0x[0-9a-f]{64}$/)
    signed.journal.replace = async () => malformed as unknown as boolean
    expect(await signed.service.broadcastOnce(signed.id)).toBeNull()
    expect(signed.broadcastSignedClaim).not.toHaveBeenCalled()
  }
})
it('broadcasts the validated snapshot when a storage adapter exposes a mutable reference', async () => {
  const f = fixture(), hash = await f.service.signOnce(f.id), expectedRaw = f.state().raw
  f.journal.read = async () => f.state()
  f.authorize.mockImplementationOnce(async () => { f.state().raw = '0x00'; return true })
  expect(await f.service.broadcastOnce(f.id)).toBe(hash)
  expect(f.broadcastSignedClaim).toHaveBeenCalledWith(expectedRaw)
})
