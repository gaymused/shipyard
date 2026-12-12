import { describe, expect, it } from 'vitest'
import { workspaceCommand } from '@/lib/workspaces/input'

const id = '11111111-1111-4111-8111-111111111111'
const actor = `0x${'a'.repeat(40)}`
describe('workspace request boundary', () => {
  it('binds publisher and SDK provenance to server values', () => {
    const command = workspaceCommand(
      {
        action: 'release',
        workspaceId: id,
        applicationId: id,
        deploymentId: id,
        label: '1.0',
        notes: '',
        documentation: '',
        migrationReport: '',
        actor: 'attacker',
        sdk: 'invented',
        p_actor: 'attacker'
      },
      actor
    )
    expect(command.args).toMatchObject({
      p_actor: actor,
      p_sdk: 'genlayer-js@2.2.0',
      p_previous: null
    })
  })
  it('rejects oversized text, invalid identifiers, forged roles, and unsupported operations', () => {
    expect(() => workspaceCommand({ action: 'create', name: 'x'.repeat(121) }, actor)).toThrow()
    expect(() =>
      workspaceCommand({ action: 'application', workspaceId: '../../other' }, actor)
    ).toThrow()
    expect(() =>
      workspaceCommand({ action: 'member', workspaceId: id, wallet: actor, role: 'owner' }, actor)
    ).toThrow()
    expect(() => workspaceCommand({ action: 'destroy', workspaceId: id }, actor)).toThrow()
  })
})
