import { expect, it, vi } from 'vitest'
import { keccak256, toHex } from 'viem'
import { initialManagedLedger, managedClaims, MANAGED_CLAIM_SCRIPT, type ManagedFaucetPolicy, type ReconciledClaim } from '@/lib/faucets/managed-claims'
const policy: ManagedFaucetPolicy = { id: 'synthetic-only', version: '1', chainId: 4221, genesisHash: `0x${'a'.repeat(64)}`, treasuryAddress: `0x${'3'.repeat(40)}`, amountBaseUnits: '9007199254740993', dailyCapBaseUnits: '18014398509481986' }
const identity = { requestId: 'request_1234567890', recipient: `0x${'1'.repeat(40)}` }
// Synthetic atomic store exercises API contracts; real Lua semantics require a
// separately isolated Redis integration. No network or provider is used here.
function store() {
  let state = JSON.parse(initialManagedLedger(policy))
  state.enabled = true // Explicit synthetic operator review; production default is disabled.
  const evalScript = vi.fn(async (_script: string, _keys: string[], args: string[]): Promise<unknown> => {
    if (!state || state.policy !== args[0]) return 'disabled'
    const claim = state.claims[args[2]]
    if (args[1] === 'reserve') {
      if (state.enabled !== true) return 'disabled'
      if (state.count && state.lastTime > Number(args[9])) return 'disabled'
      if (claim) return claim.recipient === args[6] ? 'duplicate' : 'conflict'
      if (state.active !== false) return 'busy'
      if (state.count >= 4096) return 'capacity'
      if (Object.values(state.claims).some(previous => {
        const entry = previous as {recipient: string; time: number}
        return entry.recipient === args[6] && Number(args[9]) - entry.time < 604800000
      })) return 'cooldown'
      if ((state.days[args[3]] ?? 0) >= Number(args[4])) return 'limited'
      state.days[args[3]] = (state.days[args[3]] ?? 0) + 1
      state.lastTime = Number(args[9]); state.count++
      state.claims[args[2]] = { token: args[5], recipient: args[6], status: 'uncertain', time: Number(args[9]) }
      state.active = args[2]
    } else {
      if (!claim || claim.token !== args[5] || claim.recipient !== args[6] || claim.status !== 'uncertain' || state.active !== args[2]) return 'disabled'
      if (Object.entries(state.claims).some(([id, previous]) => id !== args[2] && (previous as {transactionHash?: string}).transactionHash === args[8])) return 'conflict'
      claim.status = args[7]; claim.transactionHash = args[8]; state.active = false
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
