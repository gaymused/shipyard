import { describe, expect, it } from 'vitest'
import { dollarsToUnits, unitsToDollars, parseGeneration } from '@/lib/ai/generation'

describe('generation policy and artifacts', () => {
  it('represents the approved half-dollar cap exactly without float accumulation', () => {
    expect(dollarsToUnits('0.50')).toBe(500_000_000_000n)
    expect(unitsToDollars(dollarsToUnits('0.50'))).toBe('0.5')
    expect(dollarsToUnits('0.0000003') * 262144n + dollarsToUnits('0.000001') * 4096n).toBeLessThan(
      dollarsToUnits('0.50')
    )
  })
  it.each(['-1', 'NaN', 'Infinity', '1e9', '0.0000000000001', '99999999999'])(
    'rejects an unsupported monetary amount: %s',
    (amount) => {
      expect(() => dollarsToUnits(amount)).toThrow()
    }
  )
  it('requires both a source artifact and recognizable test assertions', () => {
    expect(() => parseGeneration('{"contract":"class Example: pass"}')).toThrow()
    expect(() =>
      parseGeneration(
        JSON.stringify({ contract: 'class Example: pass', tests: 'def test_example():\n    pass' })
      )
    ).toThrow()
    expect(
      parseGeneration(
        JSON.stringify({
          contract: 'class Example: pass',
          tests: 'def test_example():\n    assert 1 == 1',
        })
      )
    ).toHaveProperty('tests')
  })
})
