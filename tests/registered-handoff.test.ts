import { describe, expect, it } from 'vitest'
import { registrationParameters, isCapability } from '@/lib/handoff/registered'
import { decodeEnvelope, encodeEnvelope, validEnvelope } from '@/lib/handoff/protocol'

const address = `0x${'1'.repeat(40)}`
describe('registered handoff boundary', () => {
  it('accepts a bounded payable write with independent state and result capabilities', () => {
    expect(isCapability('a'.repeat(43))).toBe(true)
    expect(isCapability('a'.repeat(42))).toBe(false)
    expect(isCapability('/'.repeat(43))).toBe(false)
    expect(
      registrationParameters({
        v: 2,
        parameters: {
          action: 'write',
          network: 'studionet',
          address,
          method: 'fund',
          args: '[]',
          value: '0.0001'
        }
      })
    ).toMatchObject({ value: '0.0001', method: 'fund' })
  })
  it('rejects unregistered state injection, unsupported nodes, credentials, and remote callbacks', () => {
    for (const extra of [
      { state: 'attacker' },
      { privateKey: 'secret' },
      { callback: 'https://invalid.example' },
      { callback: 'http://user:password@localhost:3000' },
      { value: '-1' },
      { value: '0.0000000000000000001' },
      { network: 'testnet-bradbury' },
      { environmentId: 'studio-dev:0x' + 'a'.repeat(64) }
    ])
      expect(() =>
        registrationParameters({
          v: 2,
          parameters: { action: 'write', network: 'studionet', address, method: 'fund', ...extra }
        })
      ).toThrow()
  })
  it('rejects invented result versions and secret-bearing result fields', () => {
    const publicResult = {
      v: 1,
      state: 'a'.repeat(43),
      action: 'write' as const,
      ok: true,
      result: {
        txHash: `0x${'2'.repeat(64)}`,
        network: 'studionet' as const,
        outcome: 'pending' as const
      }
    }
    expect(validEnvelope(publicResult)).toBe(true)
    expect(validEnvelope({ ...publicResult, v: 2 })).toBe(false)
    expect(
      validEnvelope({ ...publicResult, result: { ...publicResult.result, signature: 'secret' } })
    ).toBe(false)
    expect(
      validEnvelope({
        ...publicResult,
        result: { ...publicResult.result, outcome: 'finalized-guaranteed' }
      })
    ).toBe(false)
    expect(decodeEnvelope(encodeEnvelope(publicResult))).toEqual(publicResult)
    expect(decodeEnvelope('a'.repeat(16385))).toBeNull()
  })
})
