import { expect, it } from 'vitest'
import { encodeAbiParameters, parseAbiParameters, type Hex } from 'viem'
import { inspectFoundationEnvelope } from '@/lib/cross-chain/foundation-envelope'

const types = parseAbiParameters('uint16, bytes32, uint32, bytes32, bytes32, bytes')
const word = (value: string) => `0x${value.repeat(64)}` as Hex
const values = [1, word('1'), 30184, word('2'), word('3'), '0x68656c6c6f'] as const
const encoded = encodeAbiParameters(types, values)
it('inspects canonical six-field bytes without claiming authentication or inventing fields', () => {
  expect(inspectFoundationEnvelope(encoded)).toEqual({ scope: 'unauthenticated-wire-inspection', authenticated: false,
    version: 1, messageId: values[1], sourceEid: values[2], sourceSender: values[3], target: values[4], payload: values[5] })
  expect(inspectFoundationEnvelope(encoded).target).toHaveLength(66)
  expect(inspectFoundationEnvelope(encoded)).not.toHaveProperty('expiresAt')
  expect(inspectFoundationEnvelope(encoded)).not.toHaveProperty('nonce')
})
it('rejects trailing bytes, truncated bytes, invalid ABI offsets and nonzero padding', () => {
  const offset = encoded.slice(0, 2 + 5 * 64) + '0'.repeat(63) + '1' + encoded.slice(2 + 6 * 64)
  const padding = encoded.slice(0, -2) + '01'
  for (const candidate of [encoded + '00', encoded.slice(0, -2), offset, padding, '0x1', '0xzz', null, {}])
    expect(() => inspectFoundationEnvelope(candidate)).toThrow()
})
it('rejects unknown versions and empty routing identities', () => {
  for (const candidate of [
    encodeAbiParameters(types, [2, ...values.slice(1)] as unknown as typeof values),
    encodeAbiParameters(types, [1, word('0'), values[2], values[3], values[4], values[5]]),
    encodeAbiParameters(types, [1, values[1], 0, values[3], values[4], values[5]]),
  ]) expect(() => inspectFoundationEnvelope(candidate)).toThrow()
})
it('bounds payload before accepting a canonical envelope', () => {
  const payload = `0x${'01'.repeat(65536)}` as Hex
  expect(inspectFoundationEnvelope(encodeAbiParameters(types, [...values.slice(0, 5), payload] as unknown as typeof values)).payload).toBe(payload)
  expect(() => inspectFoundationEnvelope(encodeAbiParameters(types, [...values.slice(0, 5), payload + '01'] as unknown as typeof values))).toThrow()
})
