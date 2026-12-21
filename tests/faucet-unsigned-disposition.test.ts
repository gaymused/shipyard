import { expect, it, vi } from 'vitest'
import { keccak256, toHex } from 'viem'
import { unsignedFaucetDisposition, DISPOSE_UNSIGNED_CLAIM } from '@/lib/faucets/unsigned-disposition'
import { MANAGED_CLAIM_SCRIPT, initialManagedLedger, managedFaucetPolicyDigest } from '@/lib/faucets/managed-claims'
import { decodePublicPreparation, PUBLIC_PREPARATION_KEY } from '@/lib/faucets/public-preparation'
import { decodePublicFaucetLedger, PUBLIC_FAUCET_LEDGER_KEY, publicFaucetReservations } from '@/lib/faucets/public-reservations'
import { FAUCET_PUBLIC_DEFAULTS } from '@/lib/faucets/public-policy'

const id = 'synthetic-unsigned-disposition-01', wallet = `0x${'22'.repeat(20)}`, actor = `0x${'aa'.repeat(32)}`
const reservation = '11111111-1111-4111-8111-111111111111', time = 40 * 86400000
const policy = { id: 'unsigned-disposition', version: '1', chainId: 4221, genesisHash: FAUCET_PUBLIC_DEFAULTS.genesisHash,
  treasuryAddress: `0x${'11'.repeat(20)}`, amountBaseUnits: (50n * 10n ** 18n).toString(), dailyCapBaseUnits: (50n * 10n ** 18n).toString(),
  aggregateCapBaseUnits: (350n * 10n ** 18n).toString(), maxGasPerClaim: '21000', maxFeePerGasBaseUnits: '100' }
const digest = managedFaucetPolicyDigest(policy), request = keccak256(toHex(id)), managedKey = `shipyard:managed-faucet:v1:${policy.id}`
function fixture() {
  const active = { requestId: id, policyDigest: digest, nonce: 3, wallet, expiresAt: time - 1, maximumFee: '2100000', stage: 'prepared', reservation }
  const intent = { reservation, policyDigest: digest, chainId: 4221, genesisHash: policy.genesisHash, sender: policy.treasuryAddress,
    recipient: wallet, amountBaseUnits: policy.amountBaseUnits, nonce: 3, expiresAt: time - 1, maxGas: '21000', maxFeePerGas: '100' }
  const managed = JSON.parse(initialManagedLedger(policy)); managed.enabled = true; managed.count = 1; managed.active = request
  managed.lastTime = time - 300001; managed.days[String(Math.floor((time - 300001) / 86400000))] = 1
  managed.claims[request] = { token: reservation, recipient: wallet, status: 'uncertain', time: time - 300001, signing: JSON.stringify({ intent, stage: 'reserved' }) }
  const values = new Map([[PUBLIC_PREPARATION_KEY, JSON.stringify({ version: 1, policyDigest: digest, active, history: [] })],
    [managedKey, JSON.stringify(managed)], [PUBLIC_FAUCET_LEDGER_KEY, JSON.stringify({ version: 1, paused: true, policy: FAUCET_PUBLIC_DEFAULTS,
      claims: [{ id, accountDigest: actor, wallet, reservedAt: time - 300001, amount: policy.amountBaseUnits, maximumFee: '2100000', status: 'reserved' }], audit: [] })]])
  const update = (key: string, change: (value: any) => void) => { const v = JSON.parse(values.get(key)!); change(v); values.set(key, JSON.stringify(v)) }
  const store = { get: async (key: string) => values.get(key) ?? null, eval: vi.fn(async (script: string, keys: string[], args: string[]) => {
    if (script === MANAGED_CLAIM_SCRIPT && args[1] === 'sign-read') return JSON.parse(values.get(keys[0])!).claims[args[2]]?.signing ?? 'disabled'
    expect(script).toBe(DISPOSE_UNSIGNED_CLAIM)
    if (keys.some((key, i) => values.get(key) !== args[i])) return 'conflict'
    keys.forEach((key, i) => values.set(key, args[i + 3])); return 'disposed'
  }) }
  const treasury: { chainId: number; genesisHash: string; address: string; latestNonce: number; pendingNonce: number } = {
    chainId: 4221, genesisHash: policy.genesisHash, address: policy.treasuryAddress, latestNonce: 3, pendingNonce: 3 }
  const dependencies = { authorizeOperator: vi.fn(async (): Promise<string | null> => actor), executionDisabled: vi.fn(async () => true),
    readTreasury: vi.fn(async () => treasury), now: () => time }
  return { values, update, store, treasury, dependencies, run: () => unsignedFaucetDisposition(policy, store, dependencies).dispose(id) }
}
it('atomically retains unsigned tombstones, consumed allocation, cooldowns and quotas without inventing finality', async () => {
  const f = fixture(); expect(await f.run()).toBe('disposed')
  const ledger = decodePublicFaucetLedger(f.values.get(PUBLIC_FAUCET_LEDGER_KEY))
  expect(ledger.claims[0]).toMatchObject({ status: 'cancelled-unsigned', cancelledAt: time, dispositionActor: actor })
  expect(ledger.claims[0].transactionHash).toBeUndefined(); expect(ledger.claims[0].finalizedAt).toBeUndefined()
  const preparation = decodePublicPreparation(f.values.get(PUBLIC_PREPARATION_KEY), digest)
  expect(preparation.active).toBeNull(); expect(preparation.unsignedDispositions?.[0].nonce).toBe(3)
  const managed = JSON.parse(f.values.get(managedKey)!)
  expect(managed.active).toBe(false); expect(managed.count).toBe(1); expect(managed.claims[request].signing).toContain('reserved')
  const controls = publicFaucetReservations(f.store, { authorizeApplicant: async () => ({ accountDigest: actor, wallet, githubCreatedAt: 0 }),
    authorizeOperator: async () => null, executionQualified: async () => false, now: () => time })
  expect(await controls.personalHistory(null)).toMatchObject({ pending: false, nextEligibleAt: time + 168 * 3600000 })
  expect(await controls.publicSummary()).toMatchObject({ wholeClaimCapacity: 0, totalBaseUnits: '0', outstandingReservedBaseUnits: '0' })
  expect(await f.run()).toBe('denied'); expect(f.store.eval.mock.calls.filter(call => call[0] === DISPOSE_UNSIGNED_CLAIM)).toHaveLength(1)
})
it.each(['allocating', 'bound'])('denies earlier %s preparation', async stage => {
  const f = fixture(); f.update(PUBLIC_PREPARATION_KEY, v => { v.active.stage = stage; if (stage === 'allocating') delete v.active.reservation })
  expect(await f.run()).toBe('denied'); expect(f.store.eval.mock.calls.filter(call => call[0] === DISPOSE_UNSIGNED_CLAIM)).toHaveLength(0)
})
it.each(['signing', 'signed', 'broadcasting', 'broadcast', 'unknown'])('never releases %s', async stage => {
  const f = fixture(); f.update(managedKey, v => { const s = JSON.parse(v.claims[request].signing); s.stage = stage; v.claims[request].signing = JSON.stringify(s) })
  expect(await f.run()).toBe('denied'); expect(f.store.eval.mock.calls.filter(call => call[0] === DISPOSE_UNSIGNED_CLAIM)).toHaveLength(0)
})
it.each(['raw', 'hash'])('denies a reserved record containing %s', async field => {
  const f = fixture(); f.update(managedKey, v => { const s = JSON.parse(v.claims[request].signing); s[field] = '0x11'; v.claims[request].signing = JSON.stringify(s) })
  expect(await f.run()).toBe('denied')
})
it('loses atomically to a concurrent signer and preserves all ledgers', async () => {
  const f = fixture(), original = f.store.eval.getMockImplementation()!
  const publicBefore = f.values.get(PUBLIC_FAUCET_LEDGER_KEY), prepBefore = f.values.get(PUBLIC_PREPARATION_KEY)
  f.store.eval.mockImplementation(async (...args) => {
    if (args[0] === DISPOSE_UNSIGNED_CLAIM) f.update(managedKey, v => { const s = JSON.parse(v.claims[request].signing); s.stage = 'signing'; v.claims[request].signing = JSON.stringify(s) })
    return original(...args)
  })
  expect(await f.run()).toBe('conflict'); expect(f.values.get(PUBLIC_FAUCET_LEDGER_KEY)).toBe(publicBefore); expect(f.values.get(PUBLIC_PREPARATION_KEY)).toBe(prepBefore)
})
it('does not retry an ambiguous atomic response; restart inspects the tombstone', async () => {
  const f = fixture(), original = f.store.eval.getMockImplementation()!
  f.store.eval.mockImplementation(async (...args) => { const result = await original(...args); if (args[0] === DISPOSE_UNSIGNED_CLAIM) throw Error('response lost'); return result })
  expect(await f.run()).toBe('unknown'); expect(await f.run()).toBe('denied'); expect(f.store.eval.mock.calls.filter(call => call[0] === DISPOSE_UNSIGNED_CLAIM)).toHaveLength(1)
})
it.each(['authority', 'enabled', 'pause', 'expiry', 'nonce', 'chain', 'genesis', 'recipient', 'amount', 'fee', 'clock'])('rejects %s gate failure', async failure => {
  const f = fixture()
  if (failure === 'authority') f.dependencies.authorizeOperator.mockResolvedValue(null)
  if (failure === 'enabled') f.dependencies.executionDisabled.mockResolvedValue(false)
  if (failure === 'pause') f.update(PUBLIC_FAUCET_LEDGER_KEY, v => { v.paused = false })
  if (failure === 'expiry') f.update(PUBLIC_PREPARATION_KEY, v => { v.active.expiresAt = time + 1 })
  if (failure === 'nonce') f.treasury.pendingNonce++
  if (failure === 'chain') f.treasury.chainId = 1
  if (failure === 'genesis') f.treasury.genesisHash = `0x${'bb'.repeat(32)}`
  if (failure === 'clock') f.dependencies.now = () => -1
  if (['recipient', 'amount', 'fee'].includes(failure)) f.update(managedKey, v => { const s = JSON.parse(v.claims[request].signing)
    if (failure === 'recipient') s.intent.recipient = policy.treasuryAddress
    if (failure === 'amount') s.intent.amountBaseUnits = '1'
    if (failure === 'fee') s.intent.maxFeePerGas = '101'
    v.claims[request].signing = JSON.stringify(s)
  })
  expect(await f.run()).toBe('denied'); expect(f.store.eval.mock.calls.filter(call => call[0] === DISPOSE_UNSIGNED_CLAIM)).toHaveLength(0)
})
