import { describe, expect, it } from 'vitest'
import LZString from 'lz-string'
import { decodeSharedSource } from '@/lib/genlayer/shared-source'
import { diffLines, hasDiff } from '@/lib/diff'

describe('shared source boundaries', () => {
  it.each([
    '',
    'hello',
    'a'.repeat(10000),
    'Python\n    greeting = "hello, world"\n',
    'café 你好 😀',
  ])('round-trips the existing URI format', (value) => {
    expect(decodeSharedSource(LZString.compressToEncodedURIComponent(value))).toBe(value)
  })
  it('stops decompression before an oversized result is accumulated', () => {
    const oversized = LZString.compressToEncodedURIComponent('a'.repeat(131_073))
    expect(decodeSharedSource(oversized)).toBeNull()
    expect(decodeSharedSource('!invalid')).toBeNull()
    expect(decodeSharedSource('a'.repeat(65_537))).toBeNull()
  })
})
describe('bounded source comparisons', () => {
  it('preserves byte-significant outer whitespace', () =>
    expect(hasDiff('text = 1\n', 'text = 1')).toBe(true))
  it('uses a bounded fallback for large unrelated inputs', () => {
    const result = diffLines('a\n'.repeat(3000), 'b\n'.repeat(3000))
    expect(result.filter((line) => line.type === 'removed')).toHaveLength(3000)
    expect(result.filter((line) => line.type === 'added')).toHaveLength(3000)
  })
})
