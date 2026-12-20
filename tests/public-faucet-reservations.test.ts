import { expect, it } from 'vitest'
import { FAUCET_PUBLIC_DEFAULTS } from '@/lib/faucets/public-policy'
import { publicFaucetReservations, decodePublicFaucetLedger } from '@/lib/faucets/public-reservations'

const day = 86400000
const wallet = `0x${'1'.repeat(40)}`, other = `0x${'2'.repeat(40)}`
const account = `0x${'a'.repeat(64)}`, second = `0x${'b'.repeat(64)}`
function fixture() {
  let raw = JSON.stringify({ version: 1, paused: false, policy: FAUCET_PUBLIC_DEFAULTS, claims: [], audit: [] })
  let at = 50 * day
  let enabled = true
  const store = { get: async () => raw, eval: async (_script: string, _keys: string[], args: string[]) => {
    if (args[0] !== raw) return 'conflict'
    raw = args[1]; return 'stored'
  } }
  const service = publicFaucetReservations(store, { now: () => at, executionQualified: async () => enabled,
    verifyBroadcast: async (_id, proof) => proof === 'signer-journal' ? { wallet, amount: FAUCET_PUBLIC_DEFAULTS.amountBaseUnits,
      chainId: 4221, genesisHash: FAUCET_PUBLIC_DEFAULTS.genesisHash, transactionHash: `0x${'c'.repeat(64)}` } : null,
    verifySettlement: async (_id, proof) => proof === 'final-receipt' ? { transactionHash: `0x${'c'.repeat(64)}`, finalizedAt: at, outcome: 'confirmed' } : null,
    authorizeOperator: async proof => proof === 'operator' ? account : null,
    authorizeApplicant: async proof => proof === 'second' ? { accountDigest: second, wallet: other, githubCreatedAt: 0 } :
      proof === 'wallet-switch' ? { accountDigest: account, wallet: other, githubCreatedAt: 0 } :
        proof === 'account-switch' ? { accountDigest: second, wallet, githubCreatedAt: 0 } :
          proof === 'young' ? { accountDigest: account, wallet, githubCreatedAt: at - day } :
            proof === 'verified' ? { accountDigest: account, wallet, githubCreatedAt: 0 } : null })
  return { service, read: () => raw, write: (value: string) => { raw = value }, advance: (value: number) => { at = value }, disable: () => { enabled = false } }
}
const budget = 1000n * 10n ** 18n
it('atomically limits concurrent reservations and keeps both account and wallet cooldowns', async () => {
  const f = fixture()
  const results = await Promise.all(Array.from({ length: 16 }, (_, i) => f.service.reserve(`request-number-${i.toString().padStart(4, '0')}`, 'verified', budget, 100n)))
  expect(results.filter(result => result.status === 'reserved')).toHaveLength(1)
  expect(JSON.parse(f.read()).claims).toHaveLength(1)
  expect(await f.service.reserve('wallet-switch-request', 'wallet-switch', budget, 100n)).toEqual({ status: 'cooldown' })
  expect(await f.service.reserve('account-switch-request', 'account-switch', budget, 100n)).toEqual({ status: 'cooldown' })
  f.advance(100 * day)
  expect(await f.service.reserve('pending-does-not-expire', 'verified', budget, 100n)).toEqual({ status: 'cooldown' })
})
it('enforces GitHub age, qualification, exact reserve and original request identity', async () => {
  const f = fixture()
  expect(await f.service.reserve('unverified-request-1', null, budget, 100n)).toEqual({ status: 'denied' })
  expect(await f.service.reserve('young-account-test-1', 'young', budget, 100n)).toEqual({ status: 'denied' })
  expect(await f.service.reserve('treasury-short-test', 'verified', 11n * 10n ** 18n, 100n)).toEqual({ status: 'treasury' })
  expect(await f.service.reserve('original-request-1', 'verified', budget, 100n)).toEqual({ status: 'reserved' })
  expect(await f.service.reserve('original-request-1', 'verified', budget, 100n)).toEqual({ status: 'duplicate' })
  expect(await f.service.reserve('original-request-1', 'second', budget, 100n)).toEqual({ status: 'denied' })
  f.disable()
  expect(await f.service.reserve('qualification-lost-1', 'second', budget, 100n)).toEqual({ status: 'unavailable' })
})
it('cannot reset reservations through policy changes or unauthorized administration', async () => {
  const f = fixture()
  expect(await f.service.reserve('original-request-1', 'verified', budget, 100n)).toEqual({ status: 'reserved' })
  expect(await f.service.configure('stranger', FAUCET_PUBLIC_DEFAULTS, true)).toBe(false)
  expect(await f.service.configure('operator', FAUCET_PUBLIC_DEFAULTS, true)).toBe(true)
  expect(await f.service.configure('operator', { ...FAUCET_PUBLIC_DEFAULTS, amountBaseUnits: '2' }, true)).toBe(false)
  expect(await f.service.reserve('new-paused-request', 'second', budget, 100n)).toEqual({ status: 'unavailable' })
  const ledger = decodePublicFaucetLedger(f.read())
  expect(ledger.claims).toHaveLength(1)
  expect(ledger.audit).toHaveLength(1)
  f.disable()
  expect(await f.service.configure('operator', FAUCET_PUBLIC_DEFAULTS, false)).toBe(false)
})
it('keeps public summaries free of claimant account identity', async () => {
  const f = fixture()
  await f.service.reserve('original-request-1', 'verified', budget, 100n)
  const ledger = JSON.parse(f.read())
  Object.assign(ledger.claims[0], { status: 'confirmed', finalizedAt: 50 * day + 1, transactionHash: `0x${'c'.repeat(64)}` })
  f.write(JSON.stringify(ledger)); f.advance(51 * day)
  const summary = await f.service.publicSummary()
  expect(summary.totalBaseUnits).toBe(FAUCET_PUBLIC_DEFAULTS.amountBaseUnits)
  expect(summary.recipients).toBe(1)
  expect(JSON.stringify(summary)).not.toContain(account)
  expect(JSON.stringify(summary)).not.toContain(wallet)
})
it('fails closed on storage loss or ambiguous writes', async () => {
  const f = fixture(); f.write('null')
  expect(await f.service.reserve('missing-ledger-test', 'verified', budget, 100n)).toEqual({ status: 'unknown' })
})
it('rejects coercible numeric record fields', () => {
  const f = fixture(), ledger = JSON.parse(f.read())
  const record = { id: 'historical-payout-1', accountDigest: account, wallet, reservedAt: day,
    amount: '1', maximumFee: '1', status: 'reserved' }
  for (const patch of [{ id: 1234567890123456 }, { amount: 1 }, { maximumFee: 1 }]) {
    ledger.claims = [{ ...record, ...patch }]
    expect(() => decodePublicFaucetLedger(JSON.stringify(ledger))).toThrow('Invalid faucet claim record')
  }
})
it('enforces exact daily and rolling weekly amounts across policy revisions', async () => {
  const f = fixture(), ledger = JSON.parse(f.read())
  ledger.policy.dailyClaims = 1
  ledger.claims = [{ id: 'historical-payout-1', accountDigest: account, wallet, reservedAt: 50 * day,
    amount: FAUCET_PUBLIC_DEFAULTS.amountBaseUnits, maximumFee: '100', status: 'confirmed', finalizedAt: 50 * day,
    transactionHash: `0x${'c'.repeat(64)}` }]
  f.write(JSON.stringify(ledger))
  expect(await f.service.reserve('daily-limit-attempt', 'second', budget, 100n)).toEqual({ status: 'quota' })
  ledger.policy.dailyClaims = 50
  ledger.policy.weeklyAmountBaseUnits = ledger.policy.dailyAmountBaseUnits
  ledger.claims[0].amount = ledger.policy.weeklyAmountBaseUnits
  ledger.claims[0].reservedAt = 49 * day
  ledger.claims[0].finalizedAt = 49 * day
  f.write(JSON.stringify(ledger))
  expect(await f.service.reserve('weekly-limit-attempt', 'second', budget, 100n)).toEqual({ status: 'quota' })
  f.advance(57 * day)
  expect(await f.service.reserve('after-rolling-window', 'second', budget, 100n)).toEqual({ status: 'reserved' })
})
it('charges delayed reservations to every current window until final reconciliation', async () => {
  const f = fixture()
  const ledger = JSON.parse(f.read())
  ledger.policy.dailyClaims = 1
  ledger.claims = [{ id: 'delayed-reservation-1', accountDigest: account, wallet, reservedAt: day,
    amount: FAUCET_PUBLIC_DEFAULTS.amountBaseUnits, maximumFee: '100', status: 'reserved' }]
  f.write(JSON.stringify(ledger))
  expect(await f.service.reserve('current-window-attempt', 'second', budget, 100n)).toEqual({ status: 'quota' })
  Object.assign(ledger.claims[0], { status: 'confirmed', finalizedAt: 50 * day, transactionHash: `0x${'c'.repeat(64)}` })
  f.write(JSON.stringify(ledger))
  expect(await f.service.reserve('current-window-attempt', 'second', budget, 100n)).toEqual({ status: 'quota' })
  ledger.claims[0].finalizedAt = 51 * day
  f.write(JSON.stringify(ledger))
  expect(await f.service.reserve('future-state-attempt', 'second', budget, 100n)).toEqual({ status: 'denied' })
})
it('recovers the original signing reference and exposes only jointly authenticated history', async () => {
  const f = fixture()
  await f.service.reserve('original-request-1', 'verified', budget, 100n)
  expect(await f.service.recordBroadcast('original-request-1', 'client-json')).toBe(false)
  expect(await f.service.recordBroadcast('original-request-1', 'signer-journal')).toBe(true)
  expect(await f.service.recordBroadcast('original-request-1', 'signer-journal')).toBe(true)
  expect(await f.service.reconcile('original-request-1', 'client-json')).toBe(false)
  expect((await f.service.personalHistory('verified')).pending).toBe(true)
  f.advance(51 * day)
  expect(await f.service.reconcile('original-request-1', 'final-receipt')).toBe(true)
  expect(await f.service.reconcile('original-request-1', 'final-receipt')).toBe(true)
  const history = await f.service.personalHistory('verified')
  expect(history.nextEligibleAt).toBe(58 * day)
  expect(history.claims).toHaveLength(1)
  expect((await f.service.personalHistory('account-switch')).claims).toEqual([])
  expect((await f.service.personalHistory('wallet-switch')).claims).toEqual([])
  expect((await f.service.publicSummary()).totalBaseUnits).toBe(FAUCET_PUBLIC_DEFAULTS.amountBaseUnits)
})

it('reserves one unsplit 50 GEN payout only at the full treasury funding floor', async () => {
  const gen = 10n ** 18n, fee = 100n
  const short = fixture()
  expect(await short.service.reserve('full-payout-short-01', 'verified', 60n * gen + fee - 1n, fee)).toEqual({ status: 'treasury' })
  expect(JSON.parse(short.read()).claims).toHaveLength(0)
  expect(await short.service.reserve('full-payout-exact-01', 'verified', 60n * gen + fee, fee)).toEqual({ status: 'reserved' })
  expect(JSON.parse(short.read()).claims).toMatchObject([{ amount: (50n * gen).toString(), maximumFee: '100' }])
})
it('holds both identity cooldowns until exactly 168 rolling hours after settlement', async () => {
  const f = fixture()
  expect(await f.service.reserve('rolling-original-01', 'verified', budget, 100n)).toEqual({ status: 'reserved' })
  expect(await f.service.recordBroadcast('rolling-original-01', 'signer-journal')).toBe(true)
  expect(await f.service.reconcile('rolling-original-01', 'final-receipt')).toBe(true)
  f.advance(57 * day - 1)
  expect(await f.service.reserve('rolling-wallet-switch', 'wallet-switch', budget, 100n)).toEqual({ status: 'cooldown' })
  expect(await f.service.reserve('rolling-account-switch', 'account-switch', budget, 100n)).toEqual({ status: 'cooldown' })
  f.advance(57 * day)
  expect(await f.service.reserve('rolling-exact-boundary', 'verified', budget, 100n)).toEqual({ status: 'reserved' })
})
it('includes unresolved full payouts and fees in the next treasury floor', async () => {
  const f = fixture(), ledger = JSON.parse(f.read()), gen = 10n ** 18n
  ledger.policy.dailyAmountBaseUnits = (100n * gen).toString()
  f.write(JSON.stringify(ledger))
  expect(await f.service.reserve('outstanding-first-01', 'verified', budget, 200n)).toEqual({ status: 'reserved' })
  expect(await f.service.reserve('outstanding-second-01', 'second', 110n * gen + 299n, 100n)).toEqual({ status: 'treasury' })
  expect(await f.service.reserve('outstanding-second-01', 'second', 110n * gen + 300n, 100n)).toEqual({ status: 'reserved' })
})

it('reports conservative whole-claim capacity and reserve from the verified ledger', async () => {
  const f = fixture(), gen = 10n ** 18n
  expect(await f.service.publicSummary()).toMatchObject({ dailyClaimsRemaining: 50, wholeClaimCapacity: 1,
    dailyAmountRemainingBaseUnits: (50n * gen).toString(), weeklyAmountRemainingBaseUnits: (350n * gen).toString(),
    outstandingReservedBaseUnits: '0', requiredBeforeNextFeeBaseUnits: (60n * gen).toString(),
    policy: { amountBaseUnits: (50n * gen).toString() } })
  expect(await f.service.reserve('summary-full-payout-01', 'verified', budget, 100n)).toEqual({ status: 'reserved' })
  expect(await f.service.publicSummary()).toMatchObject({ totalBaseUnits: '0', dailyClaimsRemaining: 49, wholeClaimCapacity: 0,
    dailyAmountRemainingBaseUnits: '0', weeklyAmountRemainingBaseUnits: (300n * gen).toString(),
    outstandingReservedBaseUnits: (50n * gen + 100n).toString(), requiredBeforeNextFeeBaseUnits: (110n * gen + 100n).toString() })
  f.advance(100 * day)
  expect(await f.service.publicSummary()).toMatchObject({ wholeClaimCapacity: 0, dailyAmountRemainingBaseUnits: '0' })
})
