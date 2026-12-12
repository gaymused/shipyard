import { readFileSync } from 'node:fs'
import Ajv from 'ajv'
import { describe, expect, it } from 'vitest'
import { registrationParameters } from '@/lib/handoff/registered'

describe('published handoff schemas', () => {
  const ajv = new Ajv({ allErrors: true })
  const register = ajv.compile(
    JSON.parse(readFileSync('public/schemas/handoff-request-v2.json', 'utf8'))
  )
  const capability = ajv.compile(
    JSON.parse(readFileSync('public/schemas/handoff-capability-v2.json', 'utf8'))
  )
  it('accepts the runtime-supported payable request and rejects unsupported structural fields', () => {
    const body = {
      operation: 'register',
      v: 2,
      parameters: {
        action: 'write',
        network: 'studionet',
        address: `0x${'1'.repeat(40)}`,
        method: 'fund',
        value: '0.0001',
        args: '[]'
      }
    }
    expect(register(body), JSON.stringify(register.errors)).toBe(true)
    expect(registrationParameters({ v: body.v, parameters: body.parameters })).toMatchObject({
      method: 'fund'
    })
    expect(register({ ...body, privateKey: 'must-not-cross-this-boundary' })).toBe(false)
    expect(register({ ...body, v: 3 })).toBe(false)
    expect(register({ ...body, parameters: { ...body.parameters, method: undefined } })).toBe(false)
  })
  it('requires a completion payload and separate bounded capabilities', () => {
    const request = { operation: 'poll', id: 'a'.repeat(43), token: 'b'.repeat(43) }
    expect(capability(request)).toBe(true)
    expect(capability({ ...request, operation: 'complete' })).toBe(false)
    expect(capability({ ...request, token: 'b'.repeat(42) })).toBe(false)
    expect(capability({ ...request, payload: 'unexpected' })).toBe(false)
  })
})
