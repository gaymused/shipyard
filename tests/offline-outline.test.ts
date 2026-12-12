import { beforeEach, describe, expect, it } from 'vitest'
import { parseContract } from '@/lib/genlayer/parser'
import { useDeployStore } from '@/hooks/useDeployStore'

const source = `import genlayer as gl
class Helper:
    def __init__(self, ignored: int): pass
class Example(gl.contract.Contract):
    text: str
    def __init__(self, text: str = "a,b) # literal", data: dict[str, list[int]] = {"a": [1, 2]}, pair: tuple[int, int] = (1, 2)):
        self.text = text
    @gl.public.write
    def change(self, text: str = 'hello, world)', data: dict[str, int] = {"x": 1, "y": 2}) -> dict[str, int]:
        return data
    @gl.public.view
    def read(self) -> str:
        """class Fake(gl.Contract):
    def __init__(self, fake: int): pass
        """
        return self.text
`
describe('bounded offline Python outline', () => {
  it('keeps nested defaults, strings, and generic types intact in the actual contract', () => {
    const outline = parseContract(source)
    expect(outline.className).toBe('Example')
    expect(outline.constructorParams.map((param) => param.name)).toEqual(['text', 'data', 'pair'])
    expect(outline.constructorParams[0].defaultValue).toBe('"a,b) # literal"')
    expect(outline.constructorParams[1]).toMatchObject({
      rawType: 'dict[str, list[int]]',
      defaultValue: '{"a": [1, 2]}',
    })
    expect(outline.methods.map((method) => method.name)).toEqual(['change', 'read'])
    expect(outline.methods[0].params).toHaveLength(2)
    expect(outline.methods[0].returnType).toBe('dict[str, int]')
  })
  it('rejects incomplete and oversized source without evaluating it', () => {
    expect(() =>
      parseContract(
        'class Example(gl.contract.Contract):\n    def __init__(self, data: list[int] = ('
      )
    ).toThrow(/incomplete/)
    expect(() => parseContract(' '.repeat(131073))).toThrow(/size/)
    expect(
      parseContract('# class Fake(gl.Contract):\ntext = "class Fake(gl.Contract):"').className
    ).toBe('')
  })
})
describe('constructor input preservation', () => {
  beforeEach(() =>
    useDeployStore.setState({ parsedContract: null, argumentContract: null, constructorArgs: {} })
  )
  it('preserves compatible input across defaults and incomplete edits, but resets changed types', () => {
    const store = useDeployStore.getState()
    store.setParsedContract(parseContract(source))
    store.setConstructorArg('text', 'user draft')
    store.setParsedContract(null)
    store.setParsedContract(parseContract(source.replace('a,b) # literal', 'new default')))
    expect(useDeployStore.getState().constructorArgs.text).toBe('user draft')
    store.setParsedContract(
      parseContract(source.replace('text: str = "a,b) # literal"', 'text: int = 12'))
    )
    expect(useDeployStore.getState().constructorArgs.text).toBe('12')
  })
})
