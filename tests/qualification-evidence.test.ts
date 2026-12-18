import { describe, expect, it } from 'vitest'
import { qualificationDecision, type QualificationEvidence } from '@/lib/genlayer/qualification'
import { feeAllocationDigest, feeProfileTrust, parseFeeProfile } from '@/lib/genlayer/fees'
import { templateStatus } from '@/lib/genlayer/template-status'

const now = Date.parse('2026-12-16T12:00:00Z')
const observation: QualificationEvidence = {
  sourceDigest: `0x${'a'.repeat(64)}`, packageDigest: null, runner: 'pinned-runner', sdk: '2.2.0',
  runtime: 'executor-0.4', chainId: 61999, genesisHash: `0x${'b'.repeat(64)}`,
  consensusAddress: `0x${'c'.repeat(40)}`, environmentId: 'exact-environment', action: 'write',
  scenario: 'maximum-bounded-input', observationId: 'reviewed-observation',
  observedAt: '2026-12-16T11:00:00Z', expiresAt: '2026-12-16T13:00:00Z'
}
const allocation = { leaderTimeunitsAllocation: '1', validatorTimeunitsAllocation: '2', executionBudgetPerRound: '3' }

describe('environment-bound qualification', () => {
  it('requires exact identity including same-chain consensus and scenario', () => {
    expect(qualificationDecision(observation, observation, now).status).toBe('current')
    for (const field of ['sourceDigest', 'packageDigest', 'runner', 'sdk', 'runtime', 'chainId',
      'genesisHash', 'consensusAddress', 'environmentId', 'action', 'scenario'] as const) {
      const target = { ...observation, [field]: field === 'chainId' ? 61997 : 'different' }
      expect(qualificationDecision(observation, target, now).status, field).toBe('historical')
    }
  })
  it('rejects missing, revoked, future, expired and malformed observations', () => {
    expect(qualificationDecision(undefined, observation, now).status).toBe('historical')
    for (const patch of [{ invalidatedAt: 'revoked' }, { expiresAt: observation.observedAt },
      { observedAt: '2027-01-01' }, { expiresAt: 'invalid' }, { observationId: '' },
      { genesisHash: '0x01' }, { expiresAt: new Date(now).toISOString() }]) {
      expect(qualificationDecision({ ...observation, ...patch }, observation, now).status).toBe('historical')
    }
    expect(templateStatus('hello-world')?.evidenceStatus).toBe('historical')
  })
  it('never promotes imported claims and invalidates modified allocations', () => {
    const imported = parseFeeProfile(JSON.stringify({ version: 1, methods: { update: allocation },
      qualification: { ...observation, status: 'current' }, chainId: 61999 }))
    expect(feeProfileTrust(imported.methods.update, observation, undefined, now).status).toBe('imported-estimate')
    const trusted = { ...observation, allocationDigest: feeAllocationDigest(allocation) }
    expect(feeProfileTrust(allocation, observation, trusted, now).status).toBe('measured-qualified')
    expect(feeProfileTrust({ ...allocation, totalMessageFees: '1' }, observation, trusted, now).status).toBe('imported-estimate')
    expect(feeProfileTrust(allocation, observation, trusted, now + 3600000).status).toBe('imported-estimate')
  })
  it('denies malformed runtime identity even when both sides omit the same field', () => {
    const zero = { ...observation, sourceDigest: `0X${'0'.repeat(64)}` }
    expect(qualificationDecision(zero, zero, now).status).toBe('historical')
    for (const field of ['runner', 'sdk', 'runtime', 'environmentId', 'action', 'scenario']) {
      const malformed = { ...observation } as unknown as Record<string, unknown>
      delete malformed[field]
      expect(qualificationDecision(malformed as unknown as QualificationEvidence,
        malformed as unknown as QualificationEvidence, now).status).toBe('historical')
    }
    for (const observationId of [1, null, {}, []])
      expect(qualificationDecision({ ...observation, observationId } as unknown as QualificationEvidence,
        observation, now).status).toBe('historical')
  })

  it('requires a package digest string without coercing objects or arrays', () => {
    const packageDigest = `0x${'d'.repeat(64)}`
    const packaged = { ...observation, packageDigest }
    expect(qualificationDecision(packaged, packaged, now).status).toBe('current')
    for (const value of [[packageDigest], { toString: () => packageDigest }]) {
      const malformed = { ...observation, packageDigest: value } as unknown as QualificationEvidence
      expect(qualificationDecision(malformed, malformed, now).status).toBe('historical')
    }
  })
})
