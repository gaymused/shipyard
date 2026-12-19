import { describe, expect, it } from 'vitest'
import { fullNodeQualificationDecision, type FullNodeIdentity, type FullNodeObservation, type FullNodeQualification } from '@/lib/genlayer/node-qualification'
import { NETWORKS } from '@/lib/genlayer/networks'

const h = (digit: string) => `0x${digit.repeat(64)}`
const identity: FullNodeIdentity = {
  deployment: 'testnet-clarke', chainId: 4221, genesisHash: NETWORKS['testnet-clarke'].genesisHash!,
  addressManager: NETWORKS['testnet-clarke'].addressManager!.toLowerCase(), sdk: '2.2.0', version: 'v0.6.1',
  packageDigest: h('1'), installationDigest: h('2'), configurationDigest: h('3'), manifestDigest: h('4'), runtimeDigest: h('5'),
  consensusFingerprint: h('6'), rpcOrigin: 'http://127.0.0.1:19151'
}
const reviewed: FullNodeQualification = { ...identity, reviewId: 'local-fixture', observedAt: 1000, expiresAt: 90000,
  finalizedHeight: '0x123', finalizedHash: h('7') }
const current: FullNodeObservation = { ...identity, checkedAt: 2000, blocksBehind: 0, finalizedHeight: '0x123',
  finalizedHash: h('7'), reviewedFinalizedHash: h('7'), priorFinalizedHash: h('7'), deploymentVerified: true, packageVerified: true, exactFinalizedReadVerified: true }

describe('reviewed full-node identity reuse', () => {
  it('requires fresh runtime observations and never grants signing', () => {
    expect(fullNodeQualificationDecision(reviewed, current, 2001, reviewed)).toMatchObject({ qualified: true, executionEnabled: false, nextFinality: { finalizedHeight: '0x123', finalizedHash: h('7') } })
    expect(fullNodeQualificationDecision(reviewed, { ...current, checkedAt: 79999 }, 80000, reviewed).qualified).toBe(true)
    expect(fullNodeQualificationDecision(reviewed, current, 80000, reviewed).qualified).toBe(false)
  })
  it.each(['packageDigest', 'installationDigest', 'configurationDigest', 'manifestDigest', 'runtimeDigest', 'consensusFingerprint'] as const)('invalidates when %s changes', field => {
    expect(fullNodeQualificationDecision(reviewed, { ...current, [field]: h('8') }, 2001, reviewed).qualified).toBe(false)
  })
  it('rejects a sibling address, rpc origin, unproven artifact and stale review', () => {
    expect(fullNodeQualificationDecision(reviewed, { ...current, addressManager: NETWORKS['testnet-bradbury'].addressManager!.toLowerCase() }, 2001, reviewed).qualified).toBe(false)
    expect(fullNodeQualificationDecision(reviewed, { ...current, rpcOrigin: 'http://127.0.0.1:29151' }, 2001, reviewed).qualified).toBe(false)
    expect(fullNodeQualificationDecision(reviewed, { ...current, packageVerified: false }, 2001, reviewed).qualified).toBe(false)
    expect(fullNodeQualificationDecision({ ...reviewed, invalidatedAt: 1001 }, current, 2001, reviewed).qualified).toBe(false)
    expect(fullNodeQualificationDecision(reviewed, { ...current, blocksBehind: 1 }, 2001, reviewed).qualified).toBe(false)
    expect(fullNodeQualificationDecision(undefined, current, 2001, reviewed).qualified).toBe(false)
  })
  it('rejects finalized rollback or disagreement after restarting', () => {
    expect(fullNodeQualificationDecision(reviewed, { ...current, finalizedHeight: '0x122' }, 2001, reviewed).qualified).toBe(false)
    expect(fullNodeQualificationDecision(reviewed, { ...current, finalizedHash: h('8') }, 2001, reviewed).qualified).toBe(false)
    expect(fullNodeQualificationDecision(reviewed, { ...current, finalizedHeight: '0x124', reviewedFinalizedHash: h('8') }, 2001, reviewed).qualified).toBe(false)
    expect(fullNodeQualificationDecision(reviewed, { ...current, finalizedHeight: '0x124', finalizedHash: h('8') }, 2001, reviewed).qualified).toBe(true)
    const advanced = { reviewId: reviewed.reviewId, deployment: reviewed.deployment, consensusFingerprint: reviewed.consensusFingerprint, finalizedHeight: '0x124', finalizedHash: h('8') }
    expect(fullNodeQualificationDecision(reviewed, current, 2001, advanced).qualified).toBe(false)
    expect(fullNodeQualificationDecision(reviewed, { ...current, finalizedHeight: '0x125', finalizedHash: h('9'), priorFinalizedHash: h('8') }, 2001, advanced).qualified).toBe(true)
    expect(fullNodeQualificationDecision(reviewed, current, 2001, undefined).qualified).toBe(false)
    expect(fullNodeQualificationDecision(reviewed, current, 2001, { ...reviewed, deployment: 'testnet-bradbury' }).qualified).toBe(false)
  })
})
