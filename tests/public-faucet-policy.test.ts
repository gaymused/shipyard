import { expect, it } from 'vitest'
import { checkedPublicPolicy, FAUCET_PUBLIC_DEFAULTS, publicFaucetFundingRequirement } from '@/lib/faucets/public-policy'
const gen = 10n ** 18n
it('defaults to one complete 50 GEN claim and a rolling 168 hour cooldown', () => {
  expect(FAUCET_PUBLIC_DEFAULTS.amountBaseUnits).toBe((50n * gen).toString())
  expect(FAUCET_PUBLIC_DEFAULTS.cooldownMs).toBe(168 * 3600000)
  expect(FAUCET_PUBLIC_DEFAULTS.automaticRefill).toBe(false)
})
it('retains independently configurable daily and weekly global limits', () => {
  const policy = checkedPublicPolicy({ ...FAUCET_PUBLIC_DEFAULTS, dailyClaims: 20,
    dailyAmountBaseUnits: (100n * gen).toString(), weeklyAmountBaseUnits: (500n * gen).toString() })
  expect(policy.amountBaseUnits).toBe((50n * gen).toString())
  expect(policy.dailyClaims).toBe(20)
  expect(() => checkedPublicPolicy({ ...policy, dailyAmountBaseUnits: (49n * gen).toString() })).toThrow()
  expect(() => checkedPublicPolicy({ ...policy, cooldownMs: 168 * 3600000 - 1 })).toThrow()
})
it('requires a complete payout, retained reserve, exact fee and all outstanding exposure', () => {
  expect(publicFaucetFundingRequirement(FAUCET_PUBLIC_DEFAULTS, 100n)).toBe(60n * gen + 100n)
  expect(publicFaucetFundingRequirement(FAUCET_PUBLIC_DEFAULTS, 100n, 50n * gen + 200n)).toBe(110n * gen + 300n)
  expect(() => publicFaucetFundingRequirement(FAUCET_PUBLIC_DEFAULTS, -1n)).toThrow()
  expect(() => publicFaucetFundingRequirement(FAUCET_PUBLIC_DEFAULTS, 1n, 2n ** 256n)).toThrow()
})
