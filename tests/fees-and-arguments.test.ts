import { describe, expect, it } from 'vitest'
import { orderedArgs, defaultArgument } from '@/lib/genlayer/arguments'
import { parseContract, validateContract } from '@/lib/genlayer/parser'
import { feeEstimateOptions, parseFeeProfile } from '@/lib/genlayer/fees'
import { TEMPLATES } from '@/lib/genlayer/templates'

describe('transaction input safety', () => {
  it('preserves integer precision and declaration order', () => {
    expect(
      orderedArgs({ amount: '9007199254740993', note: 'hello' }, [
        { name: 'note', type: 'str', required: true },
        { name: 'amount', type: 'int', required: true }
      ])
    ).toEqual(['hello', 9007199254740993n])
  })
  it('rejects invalid JSON, booleans, unsafe numbers, and sized integer overflow', () => {
    expect(() =>
      orderedArgs({ data: '{broken' }, [{ name: 'data', type: 'dict', required: true }])
    ).toThrow()
    expect(() =>
      orderedArgs({ flag: 'yes' }, [{ name: 'flag', type: 'bool', required: true }])
    ).toThrow()
    expect(() =>
      orderedArgs({ n: 9007199254740992 }, [{ name: 'n', type: 'int', required: true }])
    ).toThrow()
    expect(() =>
      orderedArgs({ n: '256' }, [{ name: 'n', type: 'int', rawType: 'u8', required: true }])
    ).toThrow()
  })
  it('decodes string defaults without passing their Python quotes', () => {
    expect(
      defaultArgument({ name: 'greeting', type: 'str', required: false, defaultValue: '"Hello"' })
    ).toBe('Hello')
  })
  it('recognizes current source syntax and scopes the constructor to the actual contract', () => {
    const source =
      'import genlayer as gl\nfrom genlayer.types import *\nclass Current(gl.contract.Contract):\n    def __init__(self):\n        pass'
    expect(validateContract(source).valid).toBe(true)
    expect(parseContract(source).className).toBe('Current')
    expect(
      parseContract(TEMPLATES.find((item) => item.id === 'sports-bet-resolver')!.source)
        .constructorParams
    ).toEqual([])
  })
})

describe('measured fee profiles', () => {
  it('adds bounded execution headroom to network defaults without changing other allocations', () => {
    expect(
      feeEstimateOptions(undefined, 'low', {
        executionBudgetPerRound: '78852000000000',
        leaderTimeunitsAllocation: '100',
        validatorTimeunitsAllocation: '200',
        totalMessageFees: '0'
      })
    ).toMatchObject({
      executionBudgetPerRound: 98565000000000n,
      leaderTimeunitsAllocation: 100n,
      validatorTimeunitsAllocation: 200n,
      totalMessageFees: 0n
    })
    expect(() =>
      feeEstimateOptions(undefined, 'low', {
        executionBudgetPerRound: (2n ** 256n - 1n).toString()
      })
    ).toThrow(/headroom/)
  })
  it('keeps measured allocations while quoting prices separately', () => {
    const profile = parseFeeProfile(
      JSON.stringify({
        version: 1,
        network: 'studionet',
        deploy: {
          leaderTimeunitsAllocation: '125',
          validatorTimeunitsAllocation: '250',
          executionBudgetPerRound: '1000',
          totalMessageFees: '20',
          rotationsPerRound: '1'
        },
        methods: {}
      })
    )
    expect(feeEstimateOptions(profile.deploy, 'standard')).toEqual({
      leaderTimeunitsAllocation: 125n,
      validatorTimeunitsAllocation: 250n,
      executionBudgetPerRound: 1000n,
      totalMessageFees: 20n,
      appealRounds: 3n,
      rotations: [1n, 1n, 1n, 1n]
    })
  })
  it('rejects negative or overlarge allocations instead of silently defaulting', () => {
    expect(() =>
      parseFeeProfile(
        JSON.stringify({ version: 1, deploy: { leaderTimeunitsAllocation: '-1' }, methods: {} })
      )
    ).toThrow()
    expect(() => parseFeeProfile(' '.repeat(65_537))).toThrow()
  })
})
