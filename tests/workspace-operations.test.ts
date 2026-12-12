import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  historyCursor,
  readHistoryCursor,
  type HistoryScope
} from '@/lib/workspaces/history-cursor'
import { incidentCommand } from '@/lib/workspaces/operations-input'

const workspace = '775358f1-a4d4-4f8f-a0fb-5f84cc43444d',
  actor = '0x' + 'a'.repeat(40)
const scope: HistoryScope = { workspace, actor, section: 'audit', incident: null }
describe('workspace history and incident input boundaries', () => {
  beforeEach(() => vi.stubEnv('SESSION_SECRET', 'qualification-secret-material-'.repeat(3)))
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })
  it('binds signed history pages to actor, workspace, section and incident with exact 64-bit boundaries', async () => {
    const snapshot = '9223372036854775807',
      before = '9223372036854775806'
    const token = await historyCursor(scope, snapshot, before)
    expect(await readHistoryCursor(token, scope)).toEqual({ snapshot, before })
    for (const change of [
      { actor: '0x' + 'b'.repeat(40) },
      { workspace: crypto.randomUUID() },
      { section: 'releases' as const },
      { incident: crypto.randomUUID() }
    ])
      await expect(readHistoryCursor(token, { ...scope, ...change })).rejects.toThrow(
        'another view'
      )
    await expect(readHistoryCursor(token.slice(0, -8) + 'invalid', scope)).rejects.toThrow()
    await expect(historyCursor(scope, '9223372036854775808', before)).rejects.toThrow()
  })
  it('expires continuation capabilities and does not accept them as application session tokens', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-11T12:00:00Z'))
    const token = await historyCursor(scope, '100', '50')
    vi.setSystemTime(new Date('2026-12-11T12:16:00Z'))
    await expect(readHistoryCursor(token, scope)).rejects.toThrow('expired')
    expect(await readHistoryCursor(null, scope)).toEqual({ snapshot: null, before: null })
  })
  it('uses the verified actor and validates transaction and incident revision fields', () => {
    const created = incidentCommand(
      {
        action: 'create',
        workspaceId: workspace,
        title: 'Execution failed',
        description: 'Inspect the recorded failure.',
        severity: 'high',
        assignee: actor,
        releaseId: workspace,
        transactionId: '0x' + 'f'.repeat(64)
      },
      actor
    )
    expect(created).toMatchObject({
      fn: 'create_workspace_incident',
      args: {
        p_actor: actor,
        p_workspace: workspace,
        p_release: workspace,
        p_transaction: '0x' + 'f'.repeat(64)
      }
    })
    const updated = incidentCommand(
      {
        action: 'update',
        workspaceId: workspace,
        incidentId: workspace,
        revision: 3,
        status: 'resolved',
        severity: 'low',
        assignee: actor,
        message: 'Resolution recorded.'
      },
      actor
    )
    expect(updated).toMatchObject({
      fn: 'update_workspace_incident',
      args: { p_expected: 3, p_status: 'resolved' }
    })
    for (const invalid of [
      { revision: '3' },
      { revision: 0 },
      { status: 'success' },
      { actor: '0x' + 'b'.repeat(40) },
      { message: '\u0000' }
    ])
      expect(() =>
        incidentCommand(
          {
            action: 'update',
            workspaceId: workspace,
            incidentId: workspace,
            revision: 3,
            status: 'resolved',
            severity: 'low',
            assignee: actor,
            message: 'Resolution recorded.',
            ...invalid
          },
          actor
        )
      ).toThrow()
  })
})
