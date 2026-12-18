import { describe, expect, it, vi } from 'vitest'
import { keccak256 } from 'viem'
import { decodeDemonstrationPayload, encodeDemonstrationPayload, type DemonstrationPayload } from '@/lib/cross-chain/templates'
import { createLocalDeliveryExercise } from '@/lib/cross-chain/local-delivery'
import type { InboxRecord, MessageEnvelope, ReceiverPolicy } from '@/lib/cross-chain/receiver'

const examples: DemonstrationPayload[] = [
  { kind: 'hello', text: 'Hello Shipyard' },
  { kind: 'verification', documentHash: `0x${'a'.repeat(64)}`, verdict: 'unknown' },
  { kind: 'oracle', questionId: 'question-1', answer: 'Demonstration only' },
  { kind: 'request', requestId: 'request-1', question: 'What is this?' },
  { kind: 'callback', requestId: 'request-1', answer: 'A local demonstration' },
  { kind: 'monitor', messageId: 'message-1', observation: 'unknown' }
]
function fixture() {
  const policy: ReceiverPolicy = { id: 'local-exercise', version: '1', enabled: true,
    sourceChain: `eip155:4221:0x${'a'.repeat(64)}`, sourceDeployment: 'clarke-test-fixture', sourceContract: `0x${'1'.repeat(40)}`,
    destinationChain: `eip155:84532:0x${'b'.repeat(64)}`, destinationDeployment: 'local-fixture', destinationContract: `0x${'2'.repeat(40)}`,
    maxPayloadBytes: 2048, maxLifetimeMs: 10000 }
  const payload = encodeDemonstrationPayload(examples[0])
  const message: MessageEnvelope = { version: 1, sourceChain: policy.sourceChain, sourceDeployment: policy.sourceDeployment,
    sourceContract: policy.sourceContract, destinationChain: policy.destinationChain, destinationDeployment: policy.destinationDeployment,
    destinationContract: policy.destinationContract, nonce: '1', payloadHash: keccak256(payload), expiresAt: 5000 }
  const records = new Map<string, InboxRecord>() // Synthetic atomic store, not durable operational evidence.
  const dependencies = { policy, now: () => 1000, permitted: async () => true,
    authenticate: vi.fn(async (raw: unknown) => raw === 'trusted-local-fixture' ? { message, payload, authenticatedBy: 'local-fixture-adapter' } : null),
    inbox: { admit: vi.fn(async (record: InboxRecord) => {
      const previous = records.get(record.replayKey)
      if (previous) return previous.digest === record.digest ? 'duplicate' as const : 'conflict' as const
      records.set(record.replayKey, record)
      return 'accepted' as const
    }) } }
  return { dependencies, records }
}
describe('bounded nonfinancial local messaging demonstrations', () => {
  it('round trips all five template families and request/callback without executing them', () => {
    for (const example of examples) expect(decodeDemonstrationPayload(encodeDemonstrationPayload(example))).toEqual(example)
  })
  it('rejects financial execution fields, prototype keys, malformed and oversized payloads', () => {
    for (const value of [{ ...examples[0], calldata: '0x' }, { ...examples[0], text: 'a'.repeat(257) },
      { kind: '__proto__', text: 'x' }, { kind: 'hello', text: '\n' }, { kind: 'callback', requestId: '../x', answer: 'x' },
      { kind: 'monitor', messageId: 'x', observation: 'settled' }, { kind: 'verification', documentHash: 'bad', verdict: 'accepted' }])
      expect(() => encodeDemonstrationPayload(value as DemonstrationPayload)).toThrow()
    expect(() => decodeDemonstrationPayload(new Uint8Array(2049))).toThrow()
    expect(() => decodeDemonstrationPayload(new Uint8Array([255]))).toThrow()
  })
  it('retries uncertain admission using the original authenticated envelope and durable replay contract', async () => {
    const f = fixture(), original = f.dependencies.inbox.admit.getMockImplementation()!
    f.dependencies.inbox.admit.mockImplementationOnce(async record => { await original(record); throw new Error('timeout-after-commit') })
    const exercise = createLocalDeliveryExercise('trusted-local-fixture', f.dependencies)
    expect((await exercise.deliver()).result?.status).toBe('unknown')
    expect((await exercise.deliver()).result?.status).toBe('duplicate')
    expect((await exercise.deliver()).attempts).toBe(2)
    expect(f.records.size).toBe(1)
    expect(exercise.status().scope).toBe('local-inbox-demonstration-only')
  })
  it('rejects unauthenticated delivery and bounds storage-failure retries', async () => {
    const f = fixture()
    const rejected = createLocalDeliveryExercise('untrusted', f.dependencies)
    expect((await rejected.deliver()).result?.reason).toBe('unauthenticated-message')
    expect((await rejected.deliver()).attempts).toBe(1)
    f.dependencies.inbox.admit.mockRejectedValue(new Error('offline'))
    const uncertain = createLocalDeliveryExercise('trusted-local-fixture', f.dependencies)
    for (let i = 0; i < 5; i++) await uncertain.deliver()
    expect(uncertain.status().attempts).toBe(3)
    expect(uncertain.status().result?.status).toBe('unknown')
    expect(f.records.size).toBe(0)
  })
})
