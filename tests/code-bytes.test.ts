import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { decodeContractCode } from '@/lib/genlayer/code-bytes'
describe('deployed source octets', () => {
  it('preserves ZIP bytes that cannot be losslessly decoded as Python text', () => {
    const bytes = readFileSync('tests/fixtures/package-probe.zip')
    expect(decodeContractCode(bytes.toString('base64'))).toEqual(Uint8Array.from(bytes))
  })
  it('preserves a UTF-8 BOM and whitespace', () => {
    const bytes = Buffer.from('\ufeffx = "a  b"\r\n')
    expect(decodeContractCode(bytes.toString('base64'))).toEqual(Uint8Array.from(bytes))
  })
  it.each([null, '!', 'abcd===', 'YQ', 'YQ==\n', 'YR=='])(
    'rejects malformed or noncanonical code: %j',
    (value) => {
      expect(() => decodeContractCode(value)).toThrow()
    }
  )
})
