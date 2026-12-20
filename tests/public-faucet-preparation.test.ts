import { expect, it, vi } from 'vitest'
import { publicFaucetPreparation, initialPublicPreparation, PUBLIC_PREPARATION_KEY } from '@/lib/faucets/public-preparation'
import { privateKeyToAccount } from 'viem/accounts'
import { keccak256, toHex } from 'viem'
import { managedFaucetPolicyDigest } from '@/lib/faucets/managed-claims'
import { FAUCET_PUBLIC_DEFAULTS } from '@/lib/faucets/public-policy'
import { PUBLIC_FAUCET_LEDGER_KEY } from '@/lib/faucets/public-reservations'
const m = vi.hoisted(() => ({ reserve: vi.fn(), prepare: vi.fn(), read: vi.fn(), reconcile: vi.fn() }))
vi.mock('@/lib/faucets/managed-claims', async original => ({ ...await original<typeof import('@/lib/faucets/managed-claims')>(), managedClaims: () => ({ reserve: m.reserve, signingJournal: () => ({ prepare: m.prepare, read: m.read }), reconcile: m.reconcile }) }))
const signer = privateKeyToAccount(`0x${'11'.repeat(32)}`)
const unit = 10n ** 18n, requestId = 'synthetic-public-preparation-01', recipient = `0x${'2'.repeat(40)}`
const policy = { id: 'public-preparation', version: '1', chainId: 4221, genesisHash: FAUCET_PUBLIC_DEFAULTS.genesisHash, treasuryAddress: signer.address,
  amountBaseUnits: (50n * unit).toString(), dailyCapBaseUnits: (50n * unit).toString(), aggregateCapBaseUnits: (350n * unit).toString(), maxGasPerClaim: '21000', maxFeePerGasBaseUnits: '100' }
function fixture() {
  m.reserve.mockReset().mockResolvedValue({ status: 'reserved', reservation: '11111111-1111-4111-8111-111111111111' }); m.prepare.mockReset().mockResolvedValue(true); m.read.mockReset().mockResolvedValue(null); m.reconcile.mockReset()
  const values = new Map<string, string>([[PUBLIC_PREPARATION_KEY, initialPublicPreparation(policy)], [PUBLIC_FAUCET_LEDGER_KEY, JSON.stringify({ version: 1, paused: false, policy: FAUCET_PUBLIC_DEFAULTS, audit: [], claims: [{ id: requestId, accountDigest: `0x${'a'.repeat(64)}`, wallet: recipient, reservedAt: 1000, amount: policy.amountBaseUnits, maximumFee: '2100000', status: 'reserved' }] })]])
  const store = { get: vi.fn(async (key: string): Promise<unknown> => values.get(key) ?? null), eval: vi.fn(async (_script: string, keys: string[], args: string[]): Promise<unknown> => { if (values.get(keys[0]) !== args[0]) return 'conflict'; values.set(keys[0], args[1]); return 'stored' }) }
  const treasury = { chainId: 4221, genesisHash: policy.genesisHash, address: policy.treasuryAddress, balance: 60n * unit + 2100000n, latestNonce: 3, pendingNonce: 3 }
  const auth = vi.fn(async () => true), readTreasury = vi.fn(async () => treasury)
  const create = () => publicFaucetPreparation(policy, store, { authorizePreparation: auth, readTreasury, now: () => 2000 })
  return { values, store, treasury, auth, create, readTreasury }
}
it('binds public allocation to existing restricted journal without signing and retains identity after restart', async () => {
  const f = fixture(), service = f.create()
  expect(await service.prepare(requestId)).toBe('prepared')
  expect(m.reserve).toHaveBeenCalledWith({ requestId, recipient })
  expect(m.prepare).toHaveBeenCalledWith(expect.objectContaining({ amountBaseUnits: policy.amountBaseUnits, nonce: 3, maxGas: 21000n, maxFeePerGas: 100n }))
  expect(await f.create().readBinding(requestId)).toEqual({ requestId, reservation: '11111111-1111-4111-8111-111111111111' })
  expect(await f.create().prepare(requestId)).toBe('locked')
  expect(m.reserve).toHaveBeenCalledTimes(1)
})
it('serializes concurrent treasury nonce allocation with one durable lock', async () => {
  const f = fixture(), results = await Promise.all(Array.from({ length: 8 }, () => f.create().prepare(requestId)))
  expect(results.filter(x => x === 'prepared')).toHaveLength(1)
  expect(m.reserve).toHaveBeenCalledTimes(1)
})
it.each(['underfunded', 'overflow', 'negative', 'nonce', 'chain', 'denied', 'missing', 'paused', 'drift'])('denies %s before managed allocation', async reason => {
  const f = fixture()
  if (reason === 'overflow') f.treasury.balance = 2n ** 256n
  if (reason === 'negative') f.treasury.balance = -1n
  if (reason === 'underfunded') f.treasury.balance--
  if (reason === 'nonce') f.treasury.pendingNonce++
  if (reason === 'chain') f.treasury.chainId = 1
  if (reason === 'denied') f.auth.mockResolvedValue(false)
  if (reason === 'missing') f.values.delete(PUBLIC_PREPARATION_KEY)
  if (reason === 'paused') { const ledger = JSON.parse(f.values.get(PUBLIC_FAUCET_LEDGER_KEY)!); ledger.paused = true; f.values.set(PUBLIC_FAUCET_LEDGER_KEY, JSON.stringify(ledger)) }
  if (reason === 'drift') f.readTreasury.mockImplementationOnce(async () => { f.values.set(PUBLIC_FAUCET_LEDGER_KEY, 'tamper'); return f.treasury })
  expect(await f.create().prepare(requestId)).not.toBe('prepared')
  expect(m.reserve).not.toHaveBeenCalled()
})
it.each(['allocation', 'journal', 'write'])('retains uncertain %s without retry or automatic nonce reset', async reason => {
  const f = fixture()
  if (reason === 'allocation') m.reserve.mockRejectedValueOnce(Error('Response lost'))
  if (reason === 'journal') m.prepare.mockRejectedValueOnce(Error('Journal unavailable'))
  if (reason === 'write') { const original = f.store.eval.getMockImplementation()!; let count = 0; f.store.eval.mockImplementation(async (...args) => { const result = await original(...args); if (++count === 2) throw Error('Committed response lost'); return result }) }
  expect(await f.create().prepare(requestId)).toBe('unknown')
  expect(await f.create().recovery()).toMatchObject({ requestId, nonce: 3 })
  expect(await f.create().prepare(requestId)).toBe('locked')
  expect(m.reserve).toHaveBeenCalledTimes(1)
})

it('archives the original signed transaction before terminal reconciliation and retains binding after nonce release', async () => {
  const f = fixture(), service = f.create()
  expect(await service.prepare(requestId)).toBe('prepared')
  const reservation = (await service.recovery())!.reservation!
  const intent = m.prepare.mock.calls[0][0]
  const raw = await signer.signTransaction({ type: 'eip1559', chainId: 4221, nonce: 3, to: recipient as `0x${string}`, value: 50n * unit, gas: 21000n, maxFeePerGas: 100n, maxPriorityFeePerGas: 0n })
  const hash = keccak256(raw)
  m.read.mockResolvedValue({ intent, raw, hash, stage: 'broadcast' })
  const publicLedger = JSON.parse(f.values.get(PUBLIC_FAUCET_LEDGER_KEY)!)
  Object.assign(publicLedger.claims[0], { status: 'confirmed', transactionHash: hash, finalizedAt: 2000 })
  f.values.set(PUBLIC_FAUCET_LEDGER_KEY, JSON.stringify(publicLedger))
  const proof = { requestDigest: keccak256(toHex(requestId)), reservation, recipient, sender: signer.address, chainId: 4221,
    genesisHash: policy.genesisHash, amountBaseUnits: policy.amountBaseUnits, transactionHash: hash, finalized: true, outcome: 'confirmed' as const }
  m.reconcile.mockImplementation(async () => {
    // The existing managed ledger clears signing state at terminal reconciliation.
    expect(JSON.parse(f.values.get(PUBLIC_PREPARATION_KEY)!).active.signingSnapshot).toContain(hash)
    m.read.mockResolvedValue(null)
    f.values.set(`shipyard:managed-faucet:v1:${policy.id}`, JSON.stringify({ policy: managedFaucetPolicyDigest(policy), active: false,
      claims: { [proof.requestDigest]: { token: reservation, recipient, status: 'confirmed', transactionHash: hash } } }))
    return 'reconciled'
  })
  const terminal = () => publicFaucetPreparation(policy, f.store, { authorizePreparation: f.auth, readTreasury: f.readTreasury, verifyFinality: async () => proof, now: () => 3000 })
  expect(await terminal().releaseTerminal(requestId)).toBe('denied') // nonce has not yet advanced
  expect((await terminal().recovery())?.nonce).toBe(3)
  f.treasury.latestNonce = 4; f.treasury.pendingNonce = 4
  expect(await terminal().releaseTerminal(requestId)).toBe('released')
  expect(await terminal().recovery()).toBeNull()
  expect(await terminal().readBinding(requestId)).toEqual({ requestId, reservation })
  expect(await terminal().readSigningRecord(reservation)).toMatchObject({ hash, raw, intent: { nonce: 3 } })
  expect(await terminal().releaseTerminal(requestId)).toBe('released')
  expect(await terminal().prepare(requestId)).toBe('locked')
})


// Managed allocation is mocked here; the parent separately exercises actual Redis Lua.
async function terminalFixture() {
  const f = fixture()
  expect(await f.create().prepare(requestId)).toBe('prepared')
  const reservation = (await f.create().recovery())!.reservation!
  const intent = m.prepare.mock.calls[0][0]
  const raw = await signer.signTransaction({ type: 'eip1559', chainId: 4221, nonce: 3,
    to: recipient as `0x${string}`, value: 50n * unit, gas: 21000n, maxFeePerGas: 100n, maxPriorityFeePerGas: 0n })
  const hash = keccak256(raw)
  m.read.mockResolvedValue({ intent, raw, hash, stage: 'broadcast' })
  const ledger = JSON.parse(f.values.get(PUBLIC_FAUCET_LEDGER_KEY)!)
  Object.assign(ledger.claims[0], { status: 'confirmed', transactionHash: hash, finalizedAt: 2000 })
  f.values.set(PUBLIC_FAUCET_LEDGER_KEY, JSON.stringify(ledger))
  const proof = { requestDigest: keccak256(toHex(requestId)), reservation, recipient, sender: signer.address,
    chainId: 4221, genesisHash: policy.genesisHash, amountBaseUnits: policy.amountBaseUnits,
    transactionHash: hash, finalized: true, outcome: 'confirmed' as 'confirmed' | 'failed' }
  m.reconcile.mockImplementation(async () => {
    expect(JSON.parse(f.values.get(PUBLIC_PREPARATION_KEY)!).active.signingSnapshot).toContain(hash)
    m.read.mockResolvedValue(null)
    f.values.set(`shipyard:managed-faucet:v1:${policy.id}`, JSON.stringify({ policy: managedFaucetPolicyDigest(policy), active: false,
      claims: { [proof.requestDigest]: { token: reservation, recipient, status: 'confirmed', transactionHash: hash } } }))
    return 'reconciled'
  })
  f.treasury.latestNonce = 4; f.treasury.pendingNonce = 4
  const terminal = () => publicFaucetPreparation(policy, f.store, { authorizePreparation: f.auth,
    readTreasury: f.readTreasury, verifyFinality: async () => proof, now: () => 3000 })
  return { ...f, proof, reservation, raw, hash, terminal }
}
it.each(['hash', 'outcome', 'truthy-finality'])('rejects mismatched terminal %s before archival or release', async reason => {
  const f = await terminalFixture()
  if (reason === 'hash') f.proof.transactionHash = `0x${'f'.repeat(64)}`
  if (reason === 'outcome') f.proof.outcome = 'failed'
  if (reason === 'truthy-finality') Object.assign(f.proof, { finalized: 'true' })
  expect(await f.terminal().releaseTerminal(requestId)).toBe('denied')
  expect(m.reconcile).not.toHaveBeenCalled()
  expect((await f.terminal().recovery())?.signingSnapshot).toBeUndefined()
  expect((await f.terminal().recovery())?.nonce).toBe(3)
})
it('concurrent terminal release retains one original binding and archive', async () => {
  const f = await terminalFixture()
  const results = await Promise.all(Array.from({ length: 8 }, () => f.terminal().releaseTerminal(requestId)))
  expect(results).toContain('released')
  const control = JSON.parse(f.values.get(PUBLIC_PREPARATION_KEY)!)
  expect(control.active).toBeNull()
  expect(control.history).toHaveLength(1)
  expect(await f.terminal().readSigningRecord(f.reservation)).toMatchObject({ hash: f.hash, raw: f.raw })
})
it.each(['archive', 'clear'])('reconciles committed-response loss during terminal %s without replacing original identity', async stage => {
  const f = await terminalFixture(), original = f.store.eval.getMockImplementation()!
  let thrown = false
  f.store.eval.mockImplementation(async (...args) => {
    const next = JSON.parse(args[2][1]), result = await original(...args)
    if (!thrown && (stage === 'archive' ? next.active?.signingSnapshot : next.active === null)) {
      thrown = true; throw Error('Synthetic response loss after committed CAS')
    }
    return result
  })
  expect(await f.terminal().releaseTerminal(requestId)).toBe('unknown')
  expect(await f.terminal().releaseTerminal(requestId)).toBe('released')
  expect(JSON.parse(f.values.get(PUBLIC_PREPARATION_KEY)!).history).toHaveLength(1)
  expect(await f.terminal().readBinding(requestId)).toEqual({ requestId, reservation: f.reservation })
  expect(await f.terminal().readSigningRecord(f.reservation)).toMatchObject({ hash: f.hash, raw: f.raw })
  expect(m.reserve).toHaveBeenCalledTimes(1)
})
it('prepares a later distinct claim at an advanced nonce while retaining original archive', async () => {
  const f = await terminalFixture()
  expect(await f.terminal().releaseTerminal(requestId)).toBe('released')
  const nextId = 'synthetic-public-preparation-02'
  const ledger = JSON.parse(f.values.get(PUBLIC_FAUCET_LEDGER_KEY)!)
  ledger.claims.push({ id: nextId, accountDigest: `0x${'b'.repeat(64)}`, wallet: `0x${'3'.repeat(40)}`,
    reservedAt: 3000, amount: policy.amountBaseUnits, maximumFee: '2100000', status: 'reserved' })
  f.values.set(PUBLIC_FAUCET_LEDGER_KEY, JSON.stringify(ledger))
  m.reserve.mockResolvedValueOnce({ status: 'reserved', reservation: '22222222-2222-4222-8222-222222222222' })
  expect(await f.terminal().prepare(nextId)).toBe('prepared')
  expect((await f.terminal().recovery())?.nonce).toBe(4)
  expect(await f.terminal().readBinding(requestId)).toEqual({ requestId, reservation: f.reservation })
  expect(await f.terminal().readSigningRecord(f.reservation)).toMatchObject({ hash: f.hash, raw: f.raw })
})
