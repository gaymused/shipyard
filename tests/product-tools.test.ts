import { describe, expect, it } from 'vitest'
import { atomicAmount } from '@/lib/products/amount'

describe('offline asset amount conversion', () => {
  it('retains precision and requires the specified scale', () => {
    expect(atomicAmount('123456789012.34567890123456789', '18')).toBe('123456789012345678901234567890')
    expect(atomicAmount('0.000001', '6')).toBe('1')
    expect(atomicAmount('1', '0')).toBe('1')
    expect(() => atomicAmount('1.01', '0')).toThrow()
  })
  it.each(['0', '-1', '1e18', '01', 'Infinity', '1.'])('rejects invalid or nonpositive amount %s', value => {
    expect(() => atomicAmount(value, '18')).toThrow()
  })
  it('bounds precision and uint256 size', () => {
    for (const decimals of ['-1', '37', '1.5', '00']) expect(() => atomicAmount('1', decimals)).toThrow()
    expect(() => atomicAmount((2n ** 256n).toString(), '0')).toThrow()
  })
})
