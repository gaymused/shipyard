import { describe, expect, it, vi } from 'vitest'
import { keccak256 } from 'viem'
import { receiveMessage, QUALIFIED_RECEIVERS, type InboxRecord, type MessageEnvelope, type ReceiverPolicy } from '@/lib/cross-chain/receiver'

function fixture() {
  const now = 1000
  const policy: ReceiverPolicy = { id: 'test-only', version: '1', enabled: true,
    sourceChain: `eip155:4221:0x${'a'.repeat(64)}`, sourceDeployment: 'consensus-a', sourceContract: `0x${'1'.repeat(40)}`,
    destinationChain: `eip155:84532:0x${'b'.repeat(64)}`, destinationDeployment: 'consensus-b', destinationContract: `0x${'2'.repeat(40)}`,
    maxPayloadBytes: 1024, maxLifetimeMs: 10000 }
  const payload = new Uint8Array([1, 2, 3])
  const message: MessageEnvelope = { version: 1, sourceChain: policy.sourceChain, sourceDeployment: policy.sourceDeployment,
    sourceContract: policy.sourceContract, destinationChain: policy.destinationChain, destinationDeployment: policy.destinationDeployment,
    destinationContract: policy.destinationContract, nonce: '1', payloadHash: keccak256(payload), expiresAt: 5000 }
  // Atomic synthetic store contract exercised in-process; not a production durable backend.
  const records = new Map<string, InboxRecord>()
  const inbox = { admit: vi.fn(async (record: InboxRecord) => {
    const previous = records.get(record.replayKey)
    if (previous) return previous.digest === record.digest ? 'duplicate' as const : 'conflict' as const
    records.set(record.replayKey, record)
    return 'accepted' as const
  }) }
  const dependencies = { policy, authenticate: vi.fn(async () => ({ message, payload, authenticatedBy: 'test-adapter' })),
    inbox, now: () => now, permitted: vi.fn(async () => true) }
  return { dependencies, message, payload, records }
}
describe('authenticated bounded inbox receiver groundwork', () => {
  it('has no enabled receiver; authenticates before atomic replay admission', async () => {
    expect(QUALIFIED_RECEIVERS).toEqual([])
    const f = fixture()
    const results = await Promise.all(Array.from({ length: 10 }, () => receiveMessage({}, f.dependencies)))
    expect(results.filter(result => result.status === 'accepted')).toHaveLength(1)
    expect(results.filter(result => result.status === 'duplicate')).toHaveLength(9)
    expect(f.records.size).toBe(1)
  })
  it('rejects wrong source/destination consensus and contracts even with matching chains', async () => {
    for (const key of ['sourceDeployment', 'destinationDeployment', 'sourceChain', 'destinationChain', 'sourceContract', 'destinationContract'] as const) {
      const f = fixture(); f.message[key] = 'foreign'
      expect((await receiveMessage({}, f.dependencies)).status).toBe('rejected')
      expect(f.dependencies.inbox.admit).not.toHaveBeenCalled()
    }
  })
  it('does not permit changed payload or version to reuse the consumed nonce', async () => {
    const f = fixture()
    expect((await receiveMessage({}, f.dependencies)).status).toBe('accepted')
    f.dependencies.policy.version = '2'
    f.message.expiresAt++
    expect((await receiveMessage({}, f.dependencies)).reason).toBe('nonce-conflict')
    expect(f.records.size).toBe(1)
  })
  it('rejects malformed, expired, over-budget and unauthenticated input before admission', async () => {
    for (const patch of [{ nonce: '-1' }, { nonce: '01' }, { nonce: (2n ** 256n).toString() },
      { expiresAt: 1000 }, { expiresAt: 999999 }, { payloadHash: `0x${'0'.repeat(64)}` }, { version: 2 }]) {
      const f = fixture(); Object.assign(f.message, patch)
      expect((await receiveMessage({}, f.dependencies)).status).toBe('rejected')
      expect(f.dependencies.inbox.admit).not.toHaveBeenCalled()
    }
    const f = fixture(); f.dependencies.policy.maxPayloadBytes = 1
    expect((await receiveMessage({}, f.dependencies)).status).toBe('rejected')
    f.dependencies.authenticate.mockResolvedValueOnce(null as never)
    expect((await receiveMessage({}, f.dependencies)).reason).toBe('unauthenticated-message')
  })
  it('rechecks emergency policy and treats uncertain durable commit as unknown', async () => {
    const f = fixture(); f.dependencies.permitted.mockResolvedValueOnce(false)
    expect((await receiveMessage({}, f.dependencies)).reason).toBe('receiver-disabled')
    expect(f.dependencies.inbox.admit).not.toHaveBeenCalled()
    f.dependencies.inbox.admit.mockRejectedValueOnce(new Error('private backend error'))
    const result = await receiveMessage({}, f.dependencies)
    expect(result.status).toBe('unknown')
    expect(JSON.stringify(result)).not.toContain('private backend')
  })
  it('prohibits mainnet or ambiguous chain identities before calling the adapter', async () => {
    for (const chain of [`eip155:1:0x${'a'.repeat(64)}`, 'eip155:4221', `eip155:4221:0x${'0'.repeat(64)}`]) {
      const f = fixture(); f.dependencies.policy.sourceChain = chain
      expect((await receiveMessage({}, f.dependencies)).status).toBe('rejected')
      expect(f.dependencies.authenticate).not.toHaveBeenCalled()
    }
  })
  it('denies malformed, regressing and expired final clocks without durable admission', async () => {
    for (const clock of [null, NaN, Infinity, 999, 5000]) {
      const f = fixture()
      f.dependencies.now = vi.fn().mockReturnValueOnce(1000).mockReturnValueOnce(clock)
      expect((await receiveMessage({}, f.dependencies)).status).toBe('rejected')
      expect(f.dependencies.inbox.admit).not.toHaveBeenCalled()
    }
  })
})


it('retains the validated adapter authority when a caller mutates its object during the emergency check', async () => {
  const f = fixture()
  const authenticated = { message: f.message, payload: f.payload, authenticatedBy: 'original-reviewed-adapter' }
  f.dependencies.authenticate.mockResolvedValue(authenticated)
  f.dependencies.permitted.mockImplementation(async () => {
    authenticated.authenticatedBy = 'unreviewed-authority'
    authenticated.message.sourceDeployment = 'mutated-after-validation'
    authenticated.payload.fill(99)
    return true
  })
  expect((await receiveMessage({}, f.dependencies)).status).toBe('accepted')
  const recorded = [...f.records.values()][0]
  expect(recorded.authenticatedBy).toBe('original-reviewed-adapter')
  expect(recorded.message.sourceDeployment).toBe('consensus-a')
  expect(recorded.payloadHex).toBe('0x010203')
})
