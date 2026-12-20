import { expect, it, vi } from 'vitest'
import { keccak256, toHex } from 'viem'
import { initialManagedLedger, managedClaims, managedFaucetPolicyDigest, MANAGED_CLAIM_SCRIPT, type ManagedFaucetPolicy, type ReconciledClaim } from '@/lib/faucets/managed-claims'
import type { FaucetSigningRecord, FaucetSigningReservation } from '@/lib/faucets/restricted-signer'
import type { Hex } from 'viem'
const policy: ManagedFaucetPolicy = { id: 'synthetic-only', version: '1', chainId: 4221, genesisHash: `0x${'a'.repeat(64)}`, treasuryAddress: `0x${'3'.repeat(40)}`, amountBaseUnits: '9007199254740993', dailyCapBaseUnits: '18014398509481986' }
const identity = { requestId: 'request_1234567890', recipient: `0x${'1'.repeat(40)}` }
// Synthetic atomic store exercises API contracts; real Lua semantics require a
// separately isolated Redis integration. No network or provider is used here.
function store(configuration = policy) {
  let state = JSON.parse(initialManagedLedger(configuration))
  state.enabled = true // Explicit synthetic operator review; production default is disabled.
  const evalScript = vi.fn(async (_script: string, _keys: string[], args: string[]): Promise<unknown> => {
    if (!state || state.policy !== args[0]) return 'disabled'
    if ((state.journalRequired === true) !== (args[11] === 'required')) return 'disabled'
    const claim = state.claims[args[2]]
    if (args[1] === 'reserve') {
      if (state.enabled !== true) return 'disabled'
      if (state.count && state.lastTime > Number(args[9])) return 'disabled'
      if (claim) return claim.recipient === args[6] ? 'duplicate' : 'conflict'
      if (state.active !== false) return 'busy'
      if (state.count >= Number(args[10] ?? 4096)) return 'capacity'
      if (Object.values(state.claims).some(previous => {
        const entry = previous as {recipient: string; time: number}
        return entry.recipient === args[6] && Number(args[9]) - entry.time < 604800000
      })) return 'cooldown'
      if ((state.days[args[3]] ?? 0) >= Number(args[4])) return 'limited'
      state.days[args[3]] = (state.days[args[3]] ?? 0) + 1
      state.lastTime = Number(args[9]); state.count++
      state.claims[args[2]] = { token: args[5], recipient: args[6], status: 'uncertain', time: Number(args[9]) }
      state.active = args[2]
    } else if (args[1].startsWith('sign-')) {
      if (!claim || claim.token !== args[5] || claim.recipient !== args[6] || state.active !== args[2]) return 'disabled'
      if (args[1] === 'sign-read') return claim.signing ?? 'disabled'
      if (!state.enabled) return 'disabled'
      if ((claim.signing ?? '') !== args[7]) return 'conflict'
      claim.signing = args[8]
    } else {
      if (!claim || claim.token !== args[5] || claim.recipient !== args[6] || claim.status !== 'uncertain' || state.active !== args[2]) return 'disabled'
      if (state.journalRequired === true && (!claim.signing || claim.signing !== args[12])) return 'conflict'
      if (claim.signing) {
        const signing = JSON.parse(claim.signing)
        if (signing.hash !== args[8] || !['broadcasting', 'broadcast', 'unknown'].includes(signing.stage)) return 'conflict'
      }
      if (Object.entries(state.claims).some(([id, previous]) => id !== args[2] && (previous as {transactionHash?: string}).transactionHash === args[8])) return 'conflict'
      claim.status = args[7]; claim.transactionHash = args[8]; state.active = false
      delete claim.signing
    }
    return 'accepted'
  })
  return { eval: evalScript, lose: () => { state = null }, get: () => state }
}
function proof(reservation: string): ReconciledClaim {
  return { requestDigest: keccak256(toHex(identity.requestId)), reservation,
    sender: policy.treasuryAddress, recipient: identity.recipient, chainId: policy.chainId, genesisHash: policy.genesisHash,
    amountBaseUnits: policy.amountBaseUnits, transactionHash: `0x${'b'.repeat(64)}`, finalized: true, outcome: 'confirmed' }
}
it('permits one reservation under concurrency and retains permanent uncertainty on lost response', async () => {
  const redis = store(), claims = managedClaims(policy, redis, () => 1000)
  const results = await Promise.all(Array.from({ length: 10 }, () => claims.reserve(identity)))
  expect(results.filter(result => result.status === 'reserved')).toHaveLength(1)
  expect(results.filter(result => result.status === 'duplicate')).toHaveLength(9)
  const other = { ...identity, requestId: 'request_other_12345' }
  expect((await claims.reserve(other)).status).toBe('busy')
  expect((await claims.reserve({ ...identity, recipient: `0x${'2'.repeat(40)}` })).status).toBe('conflict')
  const lost = store(), original = lost.eval.getMockImplementation()!
  lost.eval.mockImplementationOnce(async (...args) => { await original(...args); throw new Error('response-lost') })
  const uncertain = managedClaims(policy, lost, () => 1000)
  expect((await uncertain.reserve(identity)).status).toBe('unknown')
  expect((await uncertain.reserve(identity)).status).toBe('duplicate')
  expect((await uncertain.reserve(other)).status).toBe('busy')
})
it('reconciles only exact finalized independent evidence and never refunds the daily counter', async () => {
  const redis = store(), claims = managedClaims(policy, redis, () => 1000)
  const result = await claims.reserve(identity)
  if (result.status !== 'reserved') throw new Error('Expected reservation.')
  for (const change of [{ finalized: false }, { amountBaseUnits: '1' }, { chainId: 1 }, { transactionHash: '0x' }])
    expect(await claims.reconcile(identity, {}, async () => ({ ...proof(result.reservation), ...change }))).toBe('denied')
  redis.get().enabled = false
  expect((await claims.reserve({ ...identity, requestId: 'other_request_12345' })).status).toBe('disabled')
  expect(await claims.reconcile(identity, {}, async () => ({ ...proof(result.reservation), outcome: 'failed' }))).toBe('reconciled')
  expect(redis.get().days['0']).toBe(1)
  redis.get().enabled = true
  expect((await claims.reserve({ ...identity, requestId: 'repeated_wallet_12345' })).status).toBe('cooldown')
  const nextIdentity = { ...identity, requestId: 'another_request_123', recipient: `0x${'2'.repeat(40)}` }
  const next = await claims.reserve(nextIdentity)
  expect(next.status).toBe('reserved')
  if (next.status !== 'reserved') throw new Error('Expected reservation.')
  expect(await claims.reconcile(nextIdentity, {}, async () => ({ ...proof(next.reservation), recipient: nextIdentity.recipient, requestDigest: keccak256(toHex(nextIdentity.requestId)) }))).toBe('denied')
})
it('binds fixed server amount and cap without Lua big-integer arithmetic; missing ledger disables', async () => {
  const redis = store(), claims = managedClaims(policy, redis, () => 1000)
  await claims.reserve(identity)
  expect(redis.eval.mock.lastCall?.[2][4]).toBe('2')
  expect(redis.eval.mock.lastCall?.[0]).toBe(MANAGED_CLAIM_SCRIPT)
  expect(MANAGED_CLAIM_SCRIPT).not.toMatch(/EXPIRE|\bDEL\b/)
  redis.lose()
  expect((await claims.reserve(identity)).status).toBe('disabled')
  expect(() => managedClaims({ ...policy, chainId: 1 }, redis)).toThrow()
  expect(() => managedClaims({ ...policy, dailyCapBaseUnits: '1' }, redis)).toThrow()
  expect(JSON.parse(initialManagedLedger(policy)).enabled).toBe(false)
})
it('atomically attaches and advances a signing journal for the exact active reservation', async () => {
  const redis = store(), claims = managedClaims(policy, redis, () => 1000)
  const reserved = await claims.reserve(identity)
  if (reserved.status !== 'reserved') throw Error('Expected reservation.')
  const journal = claims.signingJournal(identity, reserved.reservation)
  const intent: FaucetSigningReservation = { reservation: reserved.reservation, policyDigest: managedFaucetPolicyDigest(policy),
    chainId: policy.chainId, genesisHash: policy.genesisHash, sender: policy.treasuryAddress as Hex, recipient: identity.recipient as Hex,
    amountBaseUnits: policy.amountBaseUnits, nonce: 5, expiresAt: 2000, maxGas: 21000n, maxFeePerGas: 100n }
  expect(await journal.prepare({ ...intent, chainId: 42424242 })).toBe(false)
  expect(await journal.prepare(intent)).toBe(true)
  expect(await journal.prepare(intent)).toBe(false)
  const record = await journal.read(reserved.reservation)
  expect(record).toEqual({ intent, stage: 'reserved' })
  const signing: FaucetSigningRecord = { intent, stage: 'signing' }
  const results = await Promise.all([journal.replace(record!, signing), journal.replace(record!, signing)])
  expect(results.filter(Boolean)).toHaveLength(1)
  expect(await journal.replace(signing, { ...signing, intent: { ...intent, nonce: 6 }, stage: 'signed' })).toBe(false)
  const raw = '0x1234' as Hex, hash = keccak256(raw)
  const signed: FaucetSigningRecord = { ...signing, stage: 'signed', raw, hash }
  expect(await journal.replace(signing, signed)).toBe(true)
  expect(await claims.reconcile(identity, {}, async () => ({ ...proof(reserved.reservation), transactionHash: hash }))).toBe('denied')
  const broadcasting: FaucetSigningRecord = { ...signed, stage: 'broadcasting' }
  expect(await journal.replace(signed, broadcasting)).toBe(true)
  redis.get().enabled = false
  expect(await journal.replace(broadcasting, { ...signed, stage: 'broadcast' })).toBe(false)
  expect(await journal.read(reserved.reservation)).toEqual(broadcasting)
  expect(await claims.reconcile(identity, {}, async () => proof(reserved.reservation))).toBe('denied')
  expect(await claims.reconcile(identity, {}, async () => ({ ...proof(reserved.reservation), transactionHash: hash }))).toBe('reconciled')
  expect(await journal.read(reserved.reservation)).toBeNull()
})
it('retains a whole-trial cap across days and binds it and gas ceilings to the signer policy digest', async () => {
  const configuration = { ...policy, aggregateCapBaseUnits: policy.amountBaseUnits, maxGasPerClaim: '25200', maxFeePerGasBaseUnits: '20000000' }
  expect(managedFaucetPolicyDigest(configuration)).not.toBe(managedFaucetPolicyDigest(policy))
  expect(managedFaucetPolicyDigest({ ...configuration, maxFeePerGasBaseUnits: '20000001' })).not.toBe(managedFaucetPolicyDigest(configuration))
  expect(() => managedFaucetPolicyDigest({ ...configuration, maxGasPerClaim: '20000' })).toThrow()
  let clock = 1000
  const redis = store(configuration), claims = managedClaims(configuration, redis, () => clock)
  const reservation = await claims.reserve(identity)
  if (reservation.status !== 'reserved') throw Error('Expected reservation.')
  expect(await claims.reconcile(identity, {}, async () => proof(reservation.reservation))).toBe('denied')
  const journal = claims.signingJournal(identity, reservation.reservation)
  const intent: FaucetSigningReservation = { reservation: reservation.reservation, policyDigest: managedFaucetPolicyDigest(configuration),
    chainId: configuration.chainId, genesisHash: configuration.genesisHash, sender: configuration.treasuryAddress as Hex,
    recipient: identity.recipient as Hex, amountBaseUnits: configuration.amountBaseUnits, nonce: 0, expiresAt: 2000, maxGas: 21000n, maxFeePerGas: 10000000n }
  expect(await journal.prepare(intent)).toBe(true)
  const reserved: FaucetSigningRecord = { intent, stage: 'reserved' }
  const signing: FaucetSigningRecord = { intent, stage: 'signing' }
  const raw = '0x1234', hash = keccak256(raw)
  const signed: FaucetSigningRecord = { intent, stage: 'signed', raw, hash }
  const broadcasting: FaucetSigningRecord = { ...signed, stage: 'broadcasting' }
  expect(await journal.replace(reserved, signing)).toBe(true)
  expect(await journal.replace(signing, signed)).toBe(true)
  expect(await journal.replace(signed, broadcasting)).toBe(true)
  const claim = redis.get().claims[redis.get().active]
  const canonical = claim.signing
  claim.signing = JSON.stringify({ stage: 'broadcast', hash })
  expect(await claims.reconcile(identity, {}, async () => ({ ...proof(reservation.reservation), transactionHash: hash }))).toBe('denied')
  claim.signing = canonical
  const evalScript = redis.eval.getMockImplementation()!
  redis.eval.mockImplementationOnce(async (...args) => {
    const result = await evalScript(...args)
    // Change the record after the read; exact compare-and-reconcile must deny it.
    claim.signing = JSON.stringify({ stage: 'broadcast', hash })
    return result
  })
  expect(await claims.reconcile(identity, {}, async () => ({ ...proof(reservation.reservation), transactionHash: hash }))).toBe('denied')
  claim.signing = canonical
  expect(await claims.reconcile(identity, {}, async () => ({ ...proof(reservation.reservation), transactionHash: hash }))).toBe('reconciled')
  clock += 86400000
  expect((await claims.reserve({ requestId: 'request_second_12345', recipient: `0x${'2'.repeat(40)}` })).status).toBe('capacity')
})
it('rejects another beneficiary before accessing the trial ledger', async () => {
  const configuration = { ...policy, fixedRecipient: identity.recipient, aggregateCapBaseUnits: policy.amountBaseUnits,
    maxGasPerClaim: '25200', maxFeePerGasBaseUnits: '20000000' }
  const redis = store(configuration), claims = managedClaims(configuration, redis, () => 1000)
  const foreign = { ...identity, recipient: `0x${'2'.repeat(40)}` }
  expect(() => managedFaucetPolicyDigest({ ...policy, fixedRecipient: identity.recipient })).toThrow()
  expect(managedFaucetPolicyDigest(configuration)).not.toBe(managedFaucetPolicyDigest({ ...configuration, fixedRecipient: foreign.recipient }))
  expect(await claims.reserve(foreign)).toEqual({ status: 'disabled' })
  expect(redis.eval).not.toHaveBeenCalled()
  expect((await claims.reserve(identity)).status).toBe('reserved')
})
it('rejects malformed persisted signing stages and mismatched raw hash', async () => {
  const redis = store(), claims = managedClaims(policy, redis, () => 1000)
  const result = await claims.reserve(identity)
  if (result.status !== 'reserved') throw Error('Expected reservation.')
  const journal = claims.signingJournal(identity, result.reservation)
  const intent: FaucetSigningReservation = { reservation: result.reservation, policyDigest: managedFaucetPolicyDigest(policy),
    chainId: policy.chainId, genesisHash: policy.genesisHash, sender: policy.treasuryAddress as Hex, recipient: identity.recipient as Hex,
    amountBaseUnits: policy.amountBaseUnits, nonce: 0, expiresAt: 2000, maxGas: 21000n, maxFeePerGas: 100n }
  expect(await journal.prepare(intent)).toBe(true)
  const claim = redis.get().claims[redis.get().active]
  const prepared = JSON.parse(claim.signing)
  for (const altered of [{ ...prepared, stage: 'invented' }, { ...prepared, stage: 'signed', raw: '0x1234', hash: '0x00' },
    { ...prepared, stage: 'reserved', raw: '0x1234' }, '{malformed']) {
    claim.signing = typeof altered === 'string' ? altered : JSON.stringify(altered)
    expect(await journal.read(result.reservation)).toBeNull()
  }
})
it('denies backwards/out-of-range clocks and retains an exact millisecond cooldown', async () => {
  let clock = 86399999
  const redis = store(), claims = managedClaims(policy, redis, () => clock)
  const reserved = await claims.reserve(identity)
  if (reserved.status !== 'reserved') throw new Error('Expected reservation.')
  await claims.reconcile(identity, {}, async () => proof(reserved.reservation))
  const next = { ...identity, requestId: 'future_request_12345' }
  clock = 7 * 86400000
  expect((await claims.reserve(next)).status).toBe('cooldown')
  clock = 86399999 + 604800000
  expect((await claims.reserve(next)).status).toBe('reserved')
  clock = 1
  expect((await claims.reserve({ ...next, requestId: 'backwards_request_123' })).status).toBe('disabled')
  for (const value of [NaN, Infinity, -1, 253402300800000]) {
    clock = value
    expect((await claims.reserve(next)).status).toBe('disabled')
  }
})
it('snapshots reconciliation identity and preserves uncertain backend results', async () => {
  const redis = store(), claims = managedClaims(policy, redis, () => 1000)
  const reserved = await claims.reserve(identity)
  if (reserved.status !== 'reserved') throw new Error('Expected reservation.')
  const mutable = { ...identity }
  expect(await claims.reconcile(mutable, {}, async () => {
    mutable.recipient = `0x${'2'.repeat(40)}`
    return proof(reserved.reservation)
  })).toBe('reconciled')
  redis.eval.mockResolvedValueOnce({ toString: () => 'accepted' })
  expect(await claims.reconcile(identity, {}, async () => proof(reserved.reservation))).toBe('unknown')
  redis.eval.mockResolvedValueOnce({ toString: () => 'duplicate' })
  expect((await claims.reserve(identity)).status).toBe('unknown')
})
