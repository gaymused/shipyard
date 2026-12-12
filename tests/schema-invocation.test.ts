import { describe, expect, it } from 'vitest'
import { CalldataAddress, type ContractMethodBase } from 'genlayer-js/types'
import { encodeSchemaInvocation } from '@/lib/genlayer/schema'
import { encodeFormInvocation } from '@/lib/genlayer/form-values'

const method: ContractMethodBase = {
  params: [['count', 'int']],
  kwparams: { owner: 'address', enabled: 'bool', options: { $or: ['null', { $dict: 'int' }] } },
}
describe('runtime schema forms and keyword arguments', () => {
  it('encodes declared positional and keyword values without losing precision', () => {
    const encoded = encodeFormInvocation(
      {
        count: '9007199254740993',
        owner: `0x${'1'.repeat(40)}`,
        enabled: 'false',
        options: '{"limit":"9007199254740995"}',
      },
      method
    )
    expect(encoded.args).toEqual([9007199254740993n])
    expect(encoded.kwargs.owner).toBeInstanceOf(CalldataAddress)
    expect(encoded.kwargs.enabled).toBe(false)
    expect(encoded.kwargs.options).toEqual({ limit: 9007199254740995n })
  })
  it('rejects missing or undeclared keywords and wrong counts', () => {
    expect(() => encodeSchemaInvocation(['1'], {}, method)).toThrow()
    expect(() => encodeSchemaInvocation([], {}, method)).toThrow()
    expect(() => encodeSchemaInvocation(['1'], { injected: true }, method)).toThrow(/declared/)
  })
  it('keeps an explicit nullable value distinct from an empty string and invalid JSON', () => {
    expect(
      encodeFormInvocation(
        { choice: 'null' },
        { params: [['choice', { $or: ['null', 'string'] }]], kwparams: {} }
      ).args
    ).toEqual([null])
    expect(
      encodeFormInvocation(
        { choice: '""' },
        { params: [['choice', { $or: ['null', 'string'] }]], kwparams: {} }
      ).args
    ).toEqual([''])
    expect(() =>
      encodeFormInvocation({ choice: 'not JSON' }, { params: [['choice', 'any']], kwparams: {} })
    ).toThrow(/JSON/)
  })
})
