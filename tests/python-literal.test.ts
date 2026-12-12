import { describe, expect, it } from 'vitest'
import { defaultArgument } from '@/lib/genlayer/arguments'
import { pythonLiteral } from '@/lib/genlayer/python-literal'
describe('offline Python literal defaults', () => {
  it('decodes Python escapes and nested collections without evaluation', () => {
    expect(pythonLiteral("'line\\n\\x41\\u263a\\\\end'")).toBe('line\nA☺\\end')
    expect(pythonLiteral("{'key': [None, True, (1, 2)], 'large': 9007199254740993}")).toEqual({
      key: [null, true, [1n, 2n]],
      large: 9007199254740993n,
    })
    expect(
      defaultArgument({
        name: 'options',
        type: 'dict',
        required: false,
        defaultValue: "{'enabled': True, 'count': 9007199254740993}",
      })
    ).toBe('{"enabled":true,"count":"9007199254740993"}')
    expect(
      defaultArgument({ name: 'optional', type: 'unknown', required: false, defaultValue: 'None' })
    ).toBe('null')
  })
  it('does not execute defaults or silently invent values for unsupported expressions', () => {
    expect(() => pythonLiteral('__import__("os").system("anything")')).toThrow()
    expect(
      defaultArgument({ name: 'value', type: 'int', required: false, defaultValue: 'calculate()' })
    ).toBe('')
    expect(() => pythonLiteral('[1] * 10000000')).toThrow()
    expect(() => pythonLiteral('{1: "unsupported key"}')).toThrow()
  })
})
