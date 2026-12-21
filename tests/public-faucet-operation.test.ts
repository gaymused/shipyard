import { expect, it, vi } from 'vitest'
import { keccak256, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { initialManagedLedger, managedClaims, MANAGED_CLAIM_SCRIPT, type ManagedFaucetPolicy } from '@/lib/faucets/managed-claims'
import { publicFaucetOperation, type PublicFaucetOperationDependencies } from '@/lib/faucets/public-operation'
import { initialPublicPreparation, PUBLIC_PREPARATION_KEY } from '@/lib/faucets/public-preparation'
import { FAUCET_PUBLIC_DEFAULTS } from '@/lib/faucets/public-policy'
import { PUBLIC_FAUCET_LEDGER_KEY, type VerifiedFaucetApplicant } from '@/lib/faucets/public-reservations'
import type { PublicClaimCanonicalReceipt } from '@/lib/faucets/public-settlement'
import type { FaucetSigningReservation } from '@/lib/faucets/restricted-signer'

// Public synthetic key and atomic in-memory transport only. No RPC, credential,
// external signing or broadcast occurs. Real Lua/hosted durability is separate.
const account = privateKeyToAccount(`0x${'11'.repeat(32)}`)
const recipient = `0x${'22'.repeat(20)}` as Hex, id = 'synthetic-public-operation-01', unit = 10n ** 18n
const policy: ManagedFaucetPolicy = { id: 'public-operation', version: '1', chainId: 4221,
  genesisHash: FAUCET_PUBLIC_DEFAULTS.genesisHash, treasuryAddress: account.address, amountBaseUnits: (50n * unit).toString(),
  dailyCapBaseUnits: (50n * unit).toString(), aggregateCapBaseUnits: (350n * unit).toString(), maxGasPerClaim: '21000', maxFeePerGasBaseUnits: '100' }

function fixture(aggregateCapBaseUnits = policy.aggregateCapBaseUnits) {
  const configuration = { ...policy, aggregateCapBaseUnits }
  const time = 40 * 86400000, balance = 100n * unit
  const managedKey = `shipyard:managed-faucet:v1:${policy.id}`
  const managed = JSON.parse(initialManagedLedger(configuration)); managed.enabled = true
  const values = new Map<string, string>([[PUBLIC_PREPARATION_KEY, initialPublicPreparation(configuration)],
    [managedKey, JSON.stringify(managed)], [PUBLIC_FAUCET_LEDGER_KEY, JSON.stringify({ version: 1, paused: false,
      policy: FAUCET_PUBLIC_DEFAULTS, claims: [], audit: [] })]])
  const store = { get: vi.fn(async (key: string): Promise<unknown> => values.get(key) ?? null),
    eval: vi.fn(async (script: string, keys: string[], args: string[]): Promise<unknown> => {
      if (script !== MANAGED_CLAIM_SCRIPT) {
        if (values.get(keys[0]) !== args[0]) return 'conflict'
        values.set(keys[0], args[1]); return 'stored'
      }
      const state = JSON.parse(values.get(keys[0])!), claim = state.claims[args[2]]
      if (state.policy !== args[0] || state.journalRequired !== true || args[11] !== 'required') return 'disabled'
      if (args[1] === 'reserve') {
        if (!state.enabled) return 'disabled'
        if (claim) return 'duplicate'
        if (state.active !== false) return 'busy'
        if (state.count >= Number(args[10])) return 'capacity'
        if ((state.days[args[3]] ?? 0) >= Number(args[4])) return 'limited'
        state.days[args[3]] = (state.days[args[3]] ?? 0) + 1; state.count++; state.lastTime = Number(args[9])
        state.active = args[2]; state.claims[args[2]] = { token: args[5], recipient: args[6], status: 'uncertain', time: Number(args[9]) }
      } else {
        if (!claim || state.active !== args[2] || claim.token !== args[5] || claim.recipient !== args[6]) return 'disabled'
        if (args[1] === 'sign-read') return claim.signing ?? 'disabled'
        if (args[1] === 'reconcile') {
          if (claim.signing !== args[12]) return 'conflict'
          claim.status = args[7]; claim.transactionHash = args[8]; delete claim.signing; state.active = false
        } else {
          if (!state.enabled || (claim.signing ?? '') !== args[7]) return 'conflict'
          claim.signing = args[8]
        }
      }
      values.set(keys[0], JSON.stringify(state)); return 'accepted'
    }) }
  let identity: VerifiedFaucetApplicant | null = { accountDigest: `0x${'aa'.repeat(32)}`, wallet: recipient, githubCreatedAt: 0 }
  const original = structuredClone(identity)
  const treasury = { chainId: 4221, genesisHash: policy.genesisHash, address: account.address, balance, latestNonce: 3, pendingNonce: 3 }
  let signed: Hex | null = null, intent: FaucetSigningReservation | null = null, canonical = false
  const authorizeAdmission = vi.fn(async () => structuredClone(original))
  const signNativeTestClaim = vi.fn(async (i: Readonly<FaucetSigningReservation>) => {
    intent = structuredClone(i)
    signed = await account.signTransaction({ type: 'eip1559', chainId: 4221, nonce: i.nonce, to: i.recipient,
      value: BigInt(i.amountBaseUnits), gas: i.maxGas, maxFeePerGas: i.maxFeePerGas, maxPriorityFeePerGas: 0n })
    return signed
  })
  const broadcastSignedClaim = vi.fn(async (raw: Hex) => keccak256(raw))
  const readCanonicalReceipt = vi.fn(async (): Promise<PublicClaimCanonicalReceipt | null> => {
    if (!canonical || !signed || !intent) return null
    treasury.latestNonce = 4; treasury.pendingNonce = 4
    const hash = keccak256(signed), beforeHash = `0x${'55'.repeat(32)}`, afterHash = `0x${'66'.repeat(32)}`, fee = 21000n * 50n
    return { finalizedAt: time, observation: { chainId: 4221, genesisHash: policy.genesisHash, finalizedHeight: 12n, canonicalBlockHash: afterHash,
      transaction: { hash, from: account.address, to: recipient, nonce: 3, value: 50n * unit, input: '0x', chainId: 4221,
        type: 'eip1559', gas: 21000n, maxFeePerGas: 100n, blockHash: afterHash, blockNumber: 11n },
      receipt: { transactionHash: hash, from: account.address, to: recipient, blockHash: afterHash, blockNumber: 11n,
        status: 'success', gasUsed: 21000n, effectiveGasPrice: 50n, contractAddress: null, logs: [] },
      before: { height: 10n, hash: beforeHash, senderBalance: balance, recipientBalance: 0n, senderNonce: 3 },
      after: { height: 11n, hash: afterHash, parentHash: beforeHash, transactionHashes: [hash],
        senderBalance: balance - fee - 50n * unit, recipientBalance: 50n * unit, senderNonce: 4 } } }
  })
  const dependencies: PublicFaucetOperationDependencies = { authenticateApplicant: async () => structuredClone(identity),
    authorizeAdmission, executionQualified: vi.fn(async () => true), readTreasury: vi.fn(async () => structuredClone(treasury)),
    signer: { authorize: vi.fn(async () => true), signNativeTestClaim, broadcastSignedClaim },
    readCanonicalReceipt, authorizeRecovery: vi.fn(async () => true), now: () => time }
  const create = () => publicFaucetOperation(configuration, store, dependencies)
  const ledger = () => JSON.parse(values.get(PUBLIC_FAUCET_LEDGER_KEY)!)
  const update = (change: (value: ReturnType<typeof ledger>) => void) => { const value = ledger(); change(value); values.set(PUBLIC_FAUCET_LEDGER_KEY, JSON.stringify(value)) }
  return { create, values, store, configuration, dependencies, authorizeAdmission, signNativeTestClaim, broadcastSignedClaim, treasury, ledger, update,
    setIdentity: (next: VerifiedFaucetApplicant | null) => { identity = next }, original,
    setCanonical: () => { canonical = true }, signedHash: () => signed ? keccak256(signed) : null }
}

it('composes admission, exact fifty GEN reservation, restricted signing and broadcast; restart recovery settles the original hash', async () => {
  const f = fixture()
  expect(await f.create().submit(id, { requestId: id })).toEqual({ status: 'broadcast', transactionHash: f.signedHash() })
  expect(f.ledger().claims[0]).toMatchObject({ amount: policy.amountBaseUnits, status: 'broadcast', transactionHash: f.signedHash() })
  f.setCanonical(); f.dependencies.executionQualified = async () => false
  expect(await f.create().recover(id)).toEqual({ status: 'confirmed', transactionHash: f.signedHash() })
  expect(await f.create().recover(id)).toEqual({ status: 'confirmed', transactionHash: f.signedHash() })
  expect(JSON.parse(f.values.get(PUBLIC_PREPARATION_KEY)!).history).toHaveLength(1)
  expect(f.signNativeTestClaim).toHaveBeenCalledTimes(1); expect(f.broadcastSignedClaim).toHaveBeenCalledTimes(1)
  expect(f.ledger().claims[0].status).toBe('confirmed')
})

it.each(['disabled', 'paused', 'chain', 'genesis', 'underfunded', 'nonce', 'policy'])('rejects %s before signing', async reason => {
  const f = fixture()
  if (reason === 'disabled') f.dependencies.executionQualified = async () => false
  if (reason === 'paused') f.update(value => { value.paused = true })
  if (reason === 'chain') f.treasury.chainId = 1
  if (reason === 'genesis') f.treasury.genesisHash = `0x${'99'.repeat(32)}`
  if (reason === 'underfunded') f.treasury.balance = 50n * unit
  if (reason === 'nonce') f.treasury.pendingNonce++
  if (reason === 'policy') f.update(value => { value.policy.amountBaseUnits = unit.toString() })
  expect((await f.create().submit(id, { requestId: id })).status).not.toBe('broadcast')
  expect(f.signNativeTestClaim).not.toHaveBeenCalled(); expect(f.broadcastSignedClaim).not.toHaveBeenCalled()
})

it.each(['account', 'wallet', 'pause', 'amount'])('rechecks %s after reservation before preparation', async reason => {
  const f = fixture(), original = f.store.eval.getMockImplementation()!
  f.store.eval.mockImplementation(async (...args) => {
    const result = await original(...args)
    if (args[1][0] === PUBLIC_FAUCET_LEDGER_KEY && result === 'stored') {
      if (reason === 'account') f.setIdentity({ ...f.original, accountDigest: `0x${'bb'.repeat(32)}` })
      if (reason === 'wallet') f.setIdentity({ ...f.original, wallet: `0x${'33'.repeat(20)}` })
      if (reason === 'pause') f.update(value => { value.paused = true })
      if (reason === 'amount') f.update(value => { value.claims[0].amount = '1' })
    }
    return result
  })
  expect((await f.create().submit(id, { requestId: id })).status).toBe('recovery-required')
  expect(f.signNativeTestClaim).not.toHaveBeenCalled(); expect(f.broadcastSignedClaim).not.toHaveBeenCalled()
})

it('rejects an admission for a switched identity without allocating either journal', async () => {
  const f = fixture(); f.authorizeAdmission.mockResolvedValue({ ...f.original, accountDigest: `0x${'bb'.repeat(32)}` })
  expect((await f.create().submit(id, { requestId: id })).status).toBe('denied')
  expect(f.ledger().claims).toHaveLength(0); expect(f.signNativeTestClaim).not.toHaveBeenCalled()
})

it('revalidates pause after signing authorization and never sends when authority is withdrawn', async () => {
  const f = fixture()
  f.dependencies.signer.authorize = async () => { f.update(value => { value.paused = true }); return true }
  expect((await f.create().submit(id, { requestId: id })).status).toBe('recovery-required')
  expect(f.signNativeTestClaim).not.toHaveBeenCalled(); expect(f.broadcastSignedClaim).not.toHaveBeenCalled()
})

it('preserves uncertain broadcast and original hash without automatically retrying; canonical recovery works while paused', async () => {
  const f = fixture()
  f.broadcastSignedClaim.mockImplementation(async () => { throw Error('Synthetic response lost after submission') })
  expect(await f.create().submit(id, { requestId: id })).toEqual({ status: 'recovery-required', transactionHash: f.signedHash() })
  expect((await f.create().submit(id, { requestId: id })).status).toBe('duplicate')
  expect((await f.create().recover(id)).status).toBe('recovery-required')
  f.update(value => { value.paused = true }); f.setCanonical()
  expect(await f.create().recover(id)).toEqual({ status: 'confirmed', transactionHash: f.signedHash() })
  expect(f.broadcastSignedClaim).toHaveBeenCalledTimes(1); expect(f.signNativeTestClaim).toHaveBeenCalledTimes(1)
})

it('never retries a signing response loss or changes its durable nonce', async () => {
  const f = fixture(); f.signNativeTestClaim.mockRejectedValue(Error('Synthetic isolated signer unavailable'))
  expect((await f.create().submit(id, { requestId: id })).status).toBe('recovery-required')
  expect((await f.create().recover(id)).status).toBe('recovery-required')
  expect((await f.create().submit(id, { requestId: id })).status).toBe('duplicate')
  expect(JSON.parse(f.values.get(PUBLIC_PREPARATION_KEY)!).active.nonce).toBe(3)
  expect(f.signNativeTestClaim).toHaveBeenCalledTimes(1); expect(f.broadcastSignedClaim).not.toHaveBeenCalled()
})

it('rejects wrong-chain signed payloads and prohibits unauthenticated recovery', async () => {
  const f = fixture()
  f.signNativeTestClaim.mockImplementation(async i => account.signTransaction({ type: 'eip1559', chainId: 1,
    nonce: i.nonce, to: i.recipient, value: BigInt(i.amountBaseUnits), gas: i.maxGas, maxFeePerGas: i.maxFeePerGas, maxPriorityFeePerGas: 0n }))
  expect((await f.create().submit(id, { requestId: id })).status).toBe('recovery-required')
  f.dependencies.authorizeRecovery = async () => false
  expect((await f.create().recover(id)).status).toBe('denied')
  expect(f.broadcastSignedClaim).not.toHaveBeenCalled()
})

it.each(['account', 'pause', 'nonce', 'qualification'])('rechecks %s after isolated signing before broadcast', async reason => {
  const f = fixture(), sign = f.signNativeTestClaim.getMockImplementation()!
  f.signNativeTestClaim.mockImplementation(async intent => {
    const raw = await sign(intent)
    if (reason === 'account') f.setIdentity({ ...f.original, accountDigest: `0x${'bb'.repeat(32)}` })
    if (reason === 'pause') f.update(value => { value.paused = true })
    if (reason === 'nonce') { f.treasury.latestNonce++; f.treasury.pendingNonce++ }
    if (reason === 'qualification') f.dependencies.executionQualified = async () => false
    return raw
  })
  expect(await f.create().submit(id, { requestId: id })).toEqual({ status: 'recovery-required', transactionHash: f.signedHash() })
  expect(f.broadcastSignedClaim).not.toHaveBeenCalled()
  expect((await f.create().recover(id)).status).toBe('recovery-required')
  expect(f.signNativeTestClaim).toHaveBeenCalledTimes(1)
})

it('retains an ambiguous public reservation commit without allocating or signing again', async () => {
  const f = fixture(), atomic = f.store.eval.getMockImplementation()!
  let lost = false
  f.store.eval.mockImplementation(async (...args) => {
    const result = await atomic(...args)
    if (!lost && args[1][0] === PUBLIC_FAUCET_LEDGER_KEY && result === 'stored') {
      lost = true; throw Error('Synthetic response lost after reservation committed')
    }
    return result
  })
  expect((await f.create().submit(id, { requestId: id })).status).toBe('unknown')
  expect((await f.create().submit(id, { requestId: id })).status).toBe('duplicate')
  expect(f.ledger().claims).toHaveLength(1)
  expect(JSON.parse(f.values.get(PUBLIC_PREPARATION_KEY)!).active).toBeNull()
  expect(f.signNativeTestClaim).not.toHaveBeenCalled(); expect(f.broadcastSignedClaim).not.toHaveBeenCalled()
})

it.each(['50000000000000000000', '100000000000000000000'])('honors a separately authorized %s lifetime budget without changing the weekly quota', async budget => {
  const f = fixture(budget)
  f.setCanonical()
  expect((await f.create().submit(id, { requestId: id })).status).toBe('confirmed')
  expect(f.ledger().policy.weeklyAmountBaseUnits).toBe((350n * unit).toString())
  const managed = JSON.parse(f.values.get(`shipyard:managed-faucet:v1:${policy.id}`)!)
  expect(managed.count).toBe(1)
  if (budget === (50n * unit).toString()) {
    const claims = managedClaims(f.configuration, f.store, () => 48 * 86400000)
    expect((await claims.reserve({ requestId: 'another-lifetime-operation', recipient: `0x${'33'.repeat(20)}` })).status).toBe('capacity')
    expect(JSON.parse(f.values.get(`shipyard:managed-faucet:v1:${policy.id}`)!).count).toBe(1)
  }
  expect(f.signNativeTestClaim).toHaveBeenCalledTimes(1); expect(f.broadcastSignedClaim).toHaveBeenCalledTimes(1)
})
