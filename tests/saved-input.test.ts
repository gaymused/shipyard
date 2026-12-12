import { describe, expect, it } from 'vitest'
import { savedCommand } from '@/lib/saved/input'
const id = '11111111-1111-4111-8111-111111111111'
const actor = '0x' + 'a'.repeat(40)
describe('saved application request boundary', () => {
  it('binds every action to the server wallet and preserves explicit watch choices', () => {
    expect(savedCommand({ action: 'save', deploymentId: id, p_actor: 'forged' }, actor)).toEqual({
      fn: 'save_default_wallet_deployment',
      args: { p_actor: actor, p_deployment: id }
    })
    expect(
      savedCommand(
        { action: 'save', collectionId: id, deploymentId: id, watch: false, remove: false },
        actor
      ).args
    ).toMatchObject({ p_actor: actor, p_watch: false, p_remove: false })
  })
  it('rejects arbitrary records, unbounded names, and ambiguous mutation choices', () => {
    expect(() => savedCommand({ action: 'collection', name: 'x'.repeat(81) }, actor)).toThrow()
    expect(() => savedCommand({ action: 'save', deploymentId: '../../private' }, actor)).toThrow()
    expect(() =>
      savedCommand(
        { action: 'save', collectionId: id, deploymentId: id, watch: 'true', remove: false },
        actor
      )
    ).toThrow()
    expect(() => savedCommand({ action: 'alert', alertId: id, dismiss: 'yes' }, actor)).toThrow()
  })
})
