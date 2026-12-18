/** Offline conversion only. Decimals must be verified for the actual asset separately. */
export function atomicAmount(amount: string, decimals: string): string {
  if (!/^(0|[1-9][0-9]?)$/.test(decimals) || Number(decimals) > 36)
    throw new Error('Enter an integer decimal precision from 0 through 36.')
  const precision = Number(decimals)
  if (!/^(0|[1-9][0-9]{0,77})(?:\.[0-9]+)?$/.test(amount) || amount.length > 116)
    throw new Error('Enter a bounded nonnegative decimal amount without exponent notation.')
  const [whole, fraction = ''] = amount.split('.')
  if (fraction.length > precision) throw new Error('The amount has more fractional digits than the specified asset precision.')
  const value = BigInt(whole + fraction.padEnd(precision, '0'))
  if (value <= 0n || value >= 2n ** 256n) throw new Error('The amount must be positive and fit in 256 bits.')
  return value.toString()
}
