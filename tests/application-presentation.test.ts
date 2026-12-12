import { describe, expect, it } from 'vitest'
import { parsePresentation, validatePresentationSchema } from '@/lib/applications/presentation'
import type { RuntimeSchema } from '@/lib/genlayer/validation'

const input = {
  name: 'Team Notebook',
  purpose: 'Read a note and request an update from its owner.',
  category: 'Collaboration',
  maintenance: 'active',
  maintenanceNote: '',
  actions: [
    {
      method: 'set_note',
      label: 'Update note',
      description: 'The contract permits the deploying owner to replace the note.',
      readonly: false,
      inputs: [
        { name: 'note', label: 'New note', help: 'Up to 500 characters.', example: 'Meeting at 10' }
      ]
    }
  ]
}
const schema = {
  ctor: { params: [], kwparams: {} },
  methods: {
    set_note: {
      params: [['note', 'string']],
      kwparams: {},
      readonly: false,
      payable: false,
      ret: 'null'
    }
  }
} as RuntimeSchema
describe('publisher application information', () => {
  it('binds action labels to runtime names without adding executable behavior or permissions', () => {
    const data = parsePresentation(input)
    expect(data.actions[0].inputs[0].example).toBe('Meeting at 10')
    expect(
      parsePresentation({
        ...input,
        actions: [
          {
            ...input.actions[0],
            inputs: [{ ...input.actions[0].inputs[0], example: '  preserve this value\n' }]
          }
        ]
      }).actions[0].inputs[0].example
    ).toBe('  preserve this value\n')
    expect(() => validatePresentationSchema(data, schema)).not.toThrow()
    expect(() => parsePresentation({ ...input, owner: 'claimed-owner' })).toThrow(/unsupported/)
    expect(() =>
      parsePresentation({ ...input, actions: [{ ...input.actions[0], value: '100' }] })
    ).toThrow(/unsupported/)
  })
  it('rejects missing methods, changed read/write types, unknown argument labels, and duplicate actions', () => {
    for (const change of [
      { method: 'missing' },
      { readonly: true },
      { inputs: [{ name: 'missing', label: 'Name', help: '' }] }
    ])
      expect(() =>
        validatePresentationSchema(
          parsePresentation({ ...input, actions: [{ ...input.actions[0], ...change }] }),
          schema
        )
      ).toThrow()
    expect(() =>
      parsePresentation({ ...input, actions: [input.actions[0], input.actions[0]] })
    ).toThrow(/unique/)
    expect(() => parsePresentation({ ...input, maintenance: 'verified-safe' })).toThrow()
  })
  it('bounds data, rejects control characters and malformed objects, and accepts a presentation without configured actions', () => {
    for (const bad of [
      null,
      [],
      { ...input, purpose: '' },
      { ...input, name: 'x'.repeat(121) },
      { ...input, actions: Array(13).fill(input.actions[0]) },
      { ...input, purpose: 'a\u0000b' }
    ])
      expect(() => parsePresentation(bad)).toThrow()
    expect(parsePresentation({ ...input, actions: [] })).toHaveProperty('actions', [])
    expect(() =>
      parsePresentation({
        ...input,
        actions: [
          { ...input.actions[0], inputs: [...input.actions[0].inputs, ...input.actions[0].inputs] }
        ]
      })
    ).toThrow(/unique/)
  })
})
