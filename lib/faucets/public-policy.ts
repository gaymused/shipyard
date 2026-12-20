import { isAddress } from 'viem'

export const FAUCET_PUBLIC_DEFAULTS = Object.freeze({
  chainId: 4221,
  genesisHash: '0x17d89764d4f4f963158fc4c5e8f2cb670c2837740b35f37081c12860c3df97e4',
  amountBaseUnits: '50000000000000000000',
  dailyClaims: 50,
  dailyAmountBaseUnits: '50000000000000000000',
  weeklyAmountBaseUnits: '350000000000000000000',
  cooldownMs: 168 * 60 * 60 * 1000,
  minimumGithubAgeMs: 30 * 86400000,
  reserveBaseUnits: '10000000000000000000',
  automaticRefill: false,
})

export type PublicFaucetPolicy = typeof FAUCET_PUBLIC_DEFAULTS extends infer P ? {
  [K in keyof P]: P[K] extends number ? number : P[K] extends string ? string : boolean
} : never

export function checkedPublicPolicy(value: PublicFaucetPolicy): PublicFaucetPolicy {
  const policy = structuredClone(value)
  const quantity = (amount: string) => typeof amount === 'string' && /^(0|[1-9][0-9]{0,77})$/.test(amount) && BigInt(amount) < 2n ** 256n
  if (policy.chainId !== 4221 || policy.genesisHash !== FAUCET_PUBLIC_DEFAULTS.genesisHash || policy.automaticRefill !== false ||
      ![policy.amountBaseUnits, policy.dailyAmountBaseUnits, policy.weeklyAmountBaseUnits, policy.reserveBaseUnits].every(quantity) ||
      BigInt(policy.amountBaseUnits) <= 0n || BigInt(policy.amountBaseUnits) > BigInt(policy.dailyAmountBaseUnits) ||
      BigInt(policy.dailyAmountBaseUnits) > BigInt(policy.weeklyAmountBaseUnits) ||
      !Number.isSafeInteger(policy.dailyClaims) || policy.dailyClaims < 1 || policy.dailyClaims > 1000 ||
      !Number.isSafeInteger(policy.cooldownMs) || policy.cooldownMs < 7 * 86400000 ||
      !Number.isSafeInteger(policy.minimumGithubAgeMs) || policy.minimumGithubAgeMs < 30 * 86400000)
    throw new Error('Invalid public faucet policy.')
  return policy
}

export function configuredFaucetTreasury() {
  const value = process.env.SHIPYARD_PUBLIC_FAUCET_TREASURY?.trim()
  return value && isAddress(value) && !/^0x0{40}$/i.test(value) ? value : null
}

/** Exact treasury floor: retained reserve plus one complete payout and all fee obligations.
 * Global limits remain independent; default daily amount allows one 50 GEN claim.
 */
export function publicFaucetFundingRequirement(policy: PublicFaucetPolicy, maximumFee: bigint, outstanding: bigint = 0n): bigint {
  const checked = checkedPublicPolicy(policy)
  if (typeof maximumFee !== 'bigint' || typeof outstanding !== 'bigint' || maximumFee < 0n || outstanding < 0n ||
      maximumFee >= 2n ** 256n || outstanding >= 2n ** 256n) throw new Error('Invalid faucet funding requirement.')
  const required = BigInt(checked.reserveBaseUnits) + BigInt(checked.amountBaseUnits) + maximumFee + outstanding
  if (required >= 2n ** 256n) throw new Error('Invalid faucet funding requirement.')
  return required
}
