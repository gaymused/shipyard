import { describe, expect, it, vi } from 'vitest'
import { inspectRecoveryGuidance } from '@/lib/records/recovery-guidance'

const target = {
  network: 'studionet' as const,
  environmentId: 'studionet:original',
  hash: '0x' + '1'.repeat(64),
  sender: '0x' + '2'.repeat(40),
  address: '0x' + '3'.repeat(40)
}
const observation = () => ({
  status: 'observed' as const,
  environment: { identity: target.environmentId, consensus_fingerprint: 'fixture-fingerprint' },
  evidence: { tx_id: target.hash, sender: target.sender, address: target.address, phase: 'decided' }
})
function dependencies() {
  return {
    identity: vi.fn().mockResolvedValue(target.environmentId),
    inspect: vi.fn().mockResolvedValue(observation()),
    capabilities: vi
      .fn()
      .mockResolvedValue({
        cancel: false,
        appealCharge: 9007199254740993001n,
        decisionId: 'active-decision'
      })
  }
}
describe('fresh receipt recovery evidence', () => {
  it('reports current supported actions and exact amounts without manufacturing a browser fee record', async () => {
    const deps = dependencies()
    const result = await inspectRecoveryGuidance(target, deps)
    expect(result).toMatchObject({
      status: 'checked',
      actions: ['appeal'],
      appealCharge: '9007199254740993001',
      topUpDeposit: null
    })
    expect(deps.capabilities.mock.calls[0][0]).toEqual({
      hash: target.hash,
      networkId: target.network,
      deploymentId: 'studionet:consensus-v0.6',
      deploymentFingerprint: 'fixture-fingerprint',
      account: target.sender,
      phase: 'decided'
    })
    expect(JSON.stringify(result)).not.toContain('fees.distribution')
  })
  it.each(['tx_id', 'sender', 'address'])(
    'does not inspect capabilities when current %s differs',
    async (field) => {
      const deps = dependencies(),
        current = observation()
      Object.assign(current.evidence, { [field]: 'mismatch' })
      deps.inspect.mockResolvedValue(current)
      expect(await inspectRecoveryGuidance(target, deps)).toMatchObject({
        status: 'unavailable',
        actions: []
      })
      expect(deps.capabilities).not.toHaveBeenCalled()
    }
  )
  it('rejects resets before and during checking and contains no dependency internals', async () => {
    const before = dependencies()
    before.identity.mockResolvedValue('replacement')
    expect((await inspectRecoveryGuidance(target, before)).status).toBe('unavailable')
    expect(before.inspect).not.toHaveBeenCalled()
    const after = dependencies()
    after.identity.mockResolvedValueOnce(target.environmentId).mockResolvedValueOnce('replacement')
    expect(await inspectRecoveryGuidance(target, after)).toMatchObject({
      status: 'unavailable',
      actions: []
    })
    const failure = dependencies()
    failure.inspect.mockRejectedValue(new Error('private internal diagnostic'))
    expect(JSON.stringify(await inspectRecoveryGuidance(target, failure))).not.toContain(
      'private internal diagnostic'
    )
  })
  it('keeps terminal guidance separate from recorded outcome and does not expose recovery actions', async () => {
    const deps = dependencies(),
      current = observation()
    current.evidence.phase = 'failed'
    deps.inspect.mockResolvedValue(current)
    deps.capabilities.mockResolvedValue({ cancel: false })
    expect(await inspectRecoveryGuidance(target, deps)).toMatchObject({
      status: 'terminal',
      phase: 'failed',
      actions: []
    })
  })
})
