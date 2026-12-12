import { readFileSync } from 'node:fs'
import Ajv from 'ajv'
import { describe, it, expect } from 'vitest'
import { NextRequest } from 'next/server'
import { GET as templates } from '@/app/api/templates/route'
import { parsePresentation } from '@/lib/applications/presentation'
import { validEnvelope } from '@/lib/handoff/protocol'
const ajv = new Ajv({ allErrors: true })
const compile = (name: string) =>
  ajv.compile(JSON.parse(readFileSync(`public/schemas/${name}.json`, 'utf8')))
describe('published product schemas match supported wire data', () => {
  it('validates every actual built-in template response and its source detail', async () => {
    const validate = compile('template-v1'),
      list = await (
        await templates(new NextRequest('https://shipyard.example/api/templates'))
      ).json()
    expect(list.length).toBe(20)
    for (const template of list) {
      expect(validate(template), JSON.stringify(validate.errors)).toBe(true)
      const detail = await (
        await templates(new NextRequest('https://shipyard.example/api/templates?id=' + template.id))
      ).json()
      expect(validate(detail), JSON.stringify(validate.errors)).toBe(true)
      expect(typeof detail.source).toBe('string')
    }
  })
  it('validates bounded publisher actions and rejects permission overrides and unknown data', () => {
    const validate = compile('application-presentation-v1'),
      presentation = {
        name: 'Value lookup',
        purpose: 'Read a value.',
        category: 'Utilities',
        maintenance: 'active',
        maintenanceNote: '',
        actions: [
          {
            method: 'get_value',
            label: 'Read',
            description: 'Read a public value.',
            readonly: true,
            inputs: [{ name: 'key', label: 'Key', help: 'Choose a key.', example: 'counter' }]
          }
        ]
      }
    expect(validate(parsePresentation(presentation)), JSON.stringify(validate.errors)).toBe(true)
    expect(validate({ ...presentation, privateKey: 'forbidden' })).toBe(false)
    expect(
      validate({ ...presentation, actions: [{ ...presentation.actions[0], payable: false }] })
    ).toBe(false)
  })
  it('preserves pending and unsuccessful public result receipts without treating transport as verification', () => {
    const validate = compile('interaction-result-v1')
    for (const envelope of [
      {
        v: 1,
        state: 'a'.repeat(43),
        action: 'write',
        ok: true,
        result: { txHash: '0x' + '1'.repeat(64), network: 'studionet', outcome: 'pending' }
      },
      {
        v: 1,
        state: 'a'.repeat(43),
        action: 'deploy',
        ok: true,
        result: { txHash: '0x' + '1'.repeat(64), network: 'studionet', pending: true }
      },
      {
        v: 1,
        state: 'a'.repeat(43),
        action: 'write',
        ok: false,
        result: { txHash: '0x' + '1'.repeat(64), network: 'studionet', outcome: 'failed' },
        error: { code: 'tx_failed', message: 'Execution failed.' }
      },
      {
        v: 1,
        state: 'a'.repeat(43),
        action: 'verify',
        ok: true,
        result: { verified: false, attributed: false }
      }
    ]) {
      expect(validEnvelope(envelope)).toBe(true)
      expect(validate(envelope), JSON.stringify(validate.errors)).toBe(true)
    }
    expect(
      validate({
        v: 1,
        state: 'a'.repeat(43),
        action: 'write',
        ok: true,
        result: { txHash: '0x' + '1'.repeat(64), network: 'studionet', signature: 'forbidden' }
      })
    ).toBe(false)
  })
})
