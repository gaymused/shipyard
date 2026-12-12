import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  buildContractPackage,
  inspectContractPackage,
  PACKAGE_ENTRY,
  PACKAGE_RUNNER,
  MAX_PACKAGE_BYTES
} from '@/lib/genlayer/contract-package'

const encode = (value: string) => new TextEncoder().encode(value)
const files = () => [
  { path: 'runner.json', bytes: encode(JSON.stringify({ Depends: PACKAGE_RUNNER })) },
  { path: PACKAGE_ENTRY, bytes: encode('import genlayer as gl\n') },
  { path: 'contract/lib.py', bytes: encode('value = "preserve  spaces"\n') }
]
describe('executor 0.4 contract packages', () => {
  it('reads a package produced independently by Python zipfile', () => {
    const result = inspectContractPackage(readFileSync('tests/fixtures/package-probe.zip'))
    expect(result.runner).toBe(PACKAGE_RUNNER)
    expect(result.entrySource).toContain('from .logic import greeting')
    expect(result.files.map((file) => file.path)).toEqual([
      'contract/__init__.py',
      'contract/logic.py',
      'runner.json'
    ])
  })
  it('builds deterministic packages without changing source bytes', () => {
    const input = files(),
      first = buildContractPackage(input),
      second = buildContractPackage([...input].reverse())
    expect(first).toEqual(second)
    const result = inspectContractPackage(first)
    expect(result.files.find((file) => file.path === 'contract/lib.py')?.bytes).toEqual(
      input[2].bytes
    )
    first.fill(0)
    expect(result.bytes[0]).toBe(0x50)
  })
  it.each([
    '../secret.py',
    '/absolute.py',
    'contract/../secret.py',
    'contract\\bad.py',
    'contract//bad.py',
    'contract/./bad.py',
    'contract/é.py'
  ])('rejects unsafe path %s', (path) => {
    expect(() => buildContractPackage([...files(), { path, bytes: encode('pass') }])).toThrow()
  })
  it('rejects duplicate names, missing entry points, unsupported runners, and file/directory collisions', () => {
    expect(() => buildContractPackage([...files(), files()[1]])).toThrow(/unique/)
    expect(() =>
      buildContractPackage(files().filter((file) => file.path !== PACKAGE_ENTRY))
    ).toThrow(/requires/)
    const wrong = files()
    wrong[0].bytes = encode(JSON.stringify({ Depends: 'py-genlayer-multi:latest' }))
    expect(() => buildContractPackage(wrong)).toThrow(/pinned/)
    expect(() =>
      buildContractPackage([...files(), { path: 'contract/lib.py/more.py', bytes: encode('pass') }])
    ).toThrow(/directory/)
  })
  it('rejects oversized files, unsupported binary text, and archive limits before parsing data', () => {
    expect(() =>
      buildContractPackage([
        ...files(),
        { path: 'contract/large.py', bytes: new Uint8Array(262145) }
      ])
    ).toThrow(/256 KiB/)
    const invalid = files()
    invalid[2].bytes = new Uint8Array([0xff])
    expect(() => buildContractPackage(invalid)).toThrow()
    expect(() => inspectContractPackage(new Uint8Array(MAX_PACKAGE_BYTES + 1))).toThrow(/512 KiB/)
  })
  it('rejects truncation, CRC corruption, extra comments, compression, and link attributes', () => {
    const original = buildContractPackage(files())
    expect(() => inspectContractPackage(original.slice(0, -1))).toThrow()
    const corrupt = original.slice()
    corrupt[50] ^= 1
    expect(() => inspectContractPackage(corrupt)).toThrow()
    const commented = new Uint8Array(original.length + 1)
    commented.set(original)
    expect(() => inspectContractPackage(commented)).toThrow()
    const compressed = original.slice(),
      cv = new DataView(compressed.buffer),
      directory = cv.getUint32(compressed.length - 6, true)
    cv.setUint16(directory + 10, 8, true)
    expect(() => inspectContractPackage(compressed)).toThrow(/uncompressed/)
    const linked = original.slice(),
      lv = new DataView(linked.buffer)
    lv.setUint32(directory + 38, 0xa1ff0000, true)
    expect(() => inspectContractPackage(linked)).toThrow(/links/)
  })
})
