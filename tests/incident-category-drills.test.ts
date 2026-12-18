import { describe, expect, it } from 'vitest'
import { keccak256 } from 'viem'
import { activateWalletSession, revokeWalletSession, walletSessionActive } from '@/lib/auth/session-registry'
import { encryptSecret, decryptSecret, signingSecret } from '@/lib/webhooks/security'
import { buildContractPackage, inspectContractPackage, PACKAGE_ENTRY, PACKAGE_RUNNER } from '@/lib/genlayer/contract-package'
import { verifyContractProof, type ContractProofPolicy, type ProofReader } from '@/lib/guardian/contract-proof'
import { evaluateTransaction, QUALIFIED_EXECUTION_ROUTES } from '@/lib/guardian/policy'
import { beginSettlement, observeSettlement } from '@/lib/settlement/monitor'
import { initialManagedLedger, managedClaims, type ManagedFaucetPolicy } from '@/lib/faucets/managed-claims'
import { receiveMessage, type InboxRecord, type MessageEnvelope, type ReceiverPolicy } from '@/lib/cross-chain/receiver'

// Local incident exercises only. RPC/authentication/storage dependencies below are
// synthetic. No hosted authority, financial key, deployment or transport is used.
const hash = (digit: string) => `0x${digit.repeat(64)}`
const account = `0x${'1'.repeat(40)}`, target = `0x${'2'.repeat(40)}`
const identity = { routeId: 'incident-local', routeVersion: '1', providerId: 'fixture',
  sourceChain: 'source-fixture', destinationChain: 'destination-fixture', messageId: 'message-local', sourceTransaction: 'original-local' }
const encode = (value: string) => new TextEncoder().encode(value)

function transactionFixture() {
  const source = { chainId: 4221, genesisHash: hash('a') }, destination = { chainId: 84532, genesisHash: hash('b') }
  const route = { id: identity.routeId, version: '1', enabled: true, source, destination, target,
    runtimeHash: hash('c'), implementationHash: null, upgradeAuthority: 'synthetic', selectors: ['0x12345678'], maxValue: '10', maxFee: '2' }
  const evidence = { id: 'synthetic-proof', routeId: route.id, routeVersion: route.version, target, observedAt: 1, expiresAt: 10000,
    source, destination, sourceBlockHash: hash('d'), targetRuntimeHash: hash('c'), implementationHash: null,
    upgradeAuthority: 'synthetic', independentReview: 'local-fixture-only' }
  const quote = { id: 'synthetic-quote', evidenceId: evidence.id, routeId: route.id, routeVersion: route.version,
    account, recipient: account, amount: '10', minimumOutput: '9', fee: '1', value: '10', expiresAt: 10000,
    calldataHash: keccak256('0x12345678') }
  return { route, evidence, quote, transaction: { chainId: 4221, from: account, to: target, data: '0x12345678', value: '10' },
    expectedAccount: account, expectedRecipient: account, expectedAmount: '10',
    emergency: { disableAll: false, disabledChains: [] as number[], disabledRoutes: [] as string[] }, now: 1000 }
}

function proofFixture() {
  const policy: ContractProofPolicy = { id: 'incident-local', version: '1', chain: { chainId: 4221, genesisHash: hash('a') },
    target, runtimeHash: keccak256('0x6000'), pinnedBlock: { number: 10n, hash: hash('b') }, maxBlockAgeMs: 10000,
    reviewReference: 'synthetic-local-only', topology: { kind: 'proxy', implementationSlot: hash('c'), implementation: account,
      implementationRuntimeHash: keccak256('0x6001'), authoritySlot: hash('d'), authorityWord: hash('e') } }
  const reader = (providerId: string): ProofReader => ({ providerId, chainId: async () => 4221,
    block: async number => ({ hash: number === 0n ? hash('a') : hash('b'), timestamp: 100n }),
    code: async address => address === target ? '0x6000' : '0x6001',
    storage: async (_address, slot) => slot === hash('c') ? `0x${'0'.repeat(24)}${'1'.repeat(40)}` : hash('e') })
  return { policy, readers: [reader('synthetic-a'), reader('synthetic-b')] }
}

describe('independently selectable local incident category drills', () => {
  it('key compromise: revokes the compromised session while replacement remains isolated', async () => {
    const compromised = `synthetic-session-${crypto.randomUUID()}`, replacement = `synthetic-session-${crypto.randomUUID()}`
    try {
      await activateWalletSession(compromised)
      await activateWalletSession(replacement)
      expect(await walletSessionActive(compromised)).toBe(true)
      await revokeWalletSession(compromised)
      expect(await walletSessionActive(compromised)).toBe(false)
      expect(await walletSessionActive(replacement)).toBe(true)
      await revokeWalletSession(compromised)
      expect(await walletSessionActive(compromised)).toBe(false)
    } finally {
      await revokeWalletSession(compromised)
      await revokeWalletSession(replacement)
    }
  })

  it('malicious dependency: rejects unpinned runner and restores byte-identical known-good package', () => {
    const files = () => [{ path: 'runner.json', bytes: encode(JSON.stringify({ Depends: PACKAGE_RUNNER })) },
      { path: PACKAGE_ENTRY, bytes: encode('import genlayer as gl\n') }]
    const good = buildContractPackage(files()), originalDigest = keccak256(good)
    const poisoned = files()
    poisoned[0].bytes = encode(JSON.stringify({ Depends: 'py-genlayer-multi:unreviewed' }))
    expect(() => buildContractPackage(poisoned)).toThrow('pinned')
    const restored = buildContractPackage(files())
    expect(keccak256(restored)).toBe(originalDigest)
    expect(inspectContractPackage(restored).runner).toBe(PACKAGE_RUNNER)
    // Package provenance validation is not an npm advisory scanner or hosted rollback.
  })

  it('RPC compromise: disagreement denies proof, then original pinned state requalifies', async () => {
    const f = proofFixture(), original = f.readers[1].block
    expect((await verifyContractProof(f.policy, f.readers, 105000)).status).toBe('verified-observation')
    f.readers[1].block = async () => ({ hash: hash('f'), timestamp: 100n })
    expect((await verifyContractProof(f.policy, f.readers, 105000)).status).toBe('mismatch')
    f.readers[1].block = original
    expect((await verifyContractProof(f.policy, f.readers, 105000)).status).toBe('verified-observation')
    expect(QUALIFIED_EXECUTION_ROUTES).toEqual([])
  })

  it('bridge incident: route containment preserves pending identity and safe observation', () => {
    const f = transactionFixture()
    expect(evaluateTransaction(f).allowed).toBe(true)
    f.emergency.disabledRoutes = [f.route.id]
    expect(evaluateTransaction(f).allowed).toBe(false)
    const pending = observeSettlement(beginSettlement(identity), { identity, observedAt: 1, kind: 'source-confirmed' })
    const unavailable = observeSettlement(pending, { identity, observedAt: 2, kind: 'unavailable' })
    expect(unavailable).toMatchObject({ sourceConfirmed: true, destinationVerified: false, availability: 'unknown', identity })
    expect(() => observeSettlement(unavailable, { identity: { ...identity, providerId: 'substitute' }, observedAt: 3,
      kind: 'source-confirmed' })).toThrow('original')
    expect(evaluateTransaction(f).allowed).toBe(false)
  })

  it('contract upgrade: implementation drift invalidates the previous proof without rewriting its policy', async () => {
    const f = proofFixture(), snapshot = structuredClone(f.policy), original = f.readers[1].storage
    f.readers[1].storage = async () => hash('f')
    expect((await verifyContractProof(f.policy, f.readers, 105000)).status).toBe('mismatch')
    expect(f.policy).toEqual(snapshot)
    f.readers[1].storage = original
    expect((await verifyContractProof(f.policy, f.readers, 105000)).status).toBe('verified-observation')
  })

  it('wrong transaction: altered wallet proposal is denied and original intent remains reviewable', () => {
    const f = transactionFixture(), original = structuredClone(f.transaction)
    for (const patch of [{ to: account }, { chainId: 1 }, { from: target }, { value: '11' }, { data: '0x1234567800' }]) {
      expect(evaluateTransaction({ ...f, transaction: { ...original, ...patch } }).allowed).toBe(false)
    }
    expect(f.transaction).toEqual(original)
    expect(evaluateTransaction(f).allowed).toBe(true)
  })

  it('faucet abuse: disabled admission survives duplicate requests and storage ambiguity', async () => {
    const policy: ManagedFaucetPolicy = { id: 'incident-local', version: '1', chainId: 4221, genesisHash: hash('a'),
      treasuryAddress: target, amountBaseUnits: '1', dailyCapBaseUnits: '2' }
    expect(JSON.parse(initialManagedLedger(policy)).enabled).toBe(false)
    let evaluations = 0
    const claims = managedClaims(policy, { eval: async () => { evaluations++; return 'disabled' } }, () => 1000)
    const request = { requestId: 'synthetic-request-001', recipient: account }
    expect(await Promise.all(Array.from({ length: 20 }, () => claims.reserve(request))))
      .toEqual(Array.from({ length: 20 }, () => ({ status: 'disabled' })))
    expect(evaluations).toBe(20)
    await expect(claims.reserve({ ...request, recipient: 'invalid' })).resolves.toEqual({ status: 'unknown' })
    expect(evaluations).toBe(20)
    const outage = managedClaims(policy, { eval: async () => { throw new Error('private-provider-detail') } }, () => 1000)
    expect(await outage.reserve(request)).toEqual({ status: 'unknown' })
    // Exact Lua concurrency, budget and AOF durability have a separate Redis harness.
  })

  it('data exposure: encrypted configuration cannot move between tenants or replacement keys', async () => {
    const secret = signingSecret(), key = Buffer.alloc(32, 7).toString('base64url'), replacement = Buffer.alloc(32, 8).toString('base64url')
    const stored = await encryptSecret(secret, 'synthetic-workspace-a', key)
    expect(stored).not.toContain(secret)
    await expect(decryptSecret(stored, 'synthetic-workspace-b', key)).rejects.toThrow()
    await expect(decryptSecret(stored, 'synthetic-workspace-a', replacement)).rejects.toThrow()
    expect(await decryptSecret(stored, 'synthetic-workspace-a', key)).toBe(secret)
  })

  it('replay: pause and restart with retained inbox never admits the same effect twice', async () => {
    const policy: ReceiverPolicy = { id: 'incident-local', version: '1', enabled: true,
      sourceChain: `eip155:4221:${hash('a')}`, sourceDeployment: 'source', sourceContract: account,
      destinationChain: `eip155:84532:${hash('b')}`, destinationDeployment: 'destination', destinationContract: target,
      maxPayloadBytes: 64, maxLifetimeMs: 10000 }
    const payload = encode('nonfinancial'), message: MessageEnvelope = { version: 1, sourceChain: policy.sourceChain,
      sourceDeployment: policy.sourceDeployment, sourceContract: account, destinationChain: policy.destinationChain,
      destinationDeployment: policy.destinationDeployment, destinationContract: target, nonce: '1', payloadHash: keccak256(payload), expiresAt: 5000 }
    const records = new Map<string, InboxRecord>()
    const inbox = { admit: async (record: InboxRecord) => {
      const prior = records.get(record.replayKey)
      if (prior) return prior.digest === record.digest ? 'duplicate' as const : 'conflict' as const
      records.set(record.replayKey, record)
      return 'accepted' as const
    } }
    let permitted = true
    const dependencies = () => ({ policy: { ...policy }, authenticate: async () => ({ message: { ...message }, payload,
      authenticatedBy: 'synthetic-local-adapter' }), inbox, now: () => 1000, permitted: async () => permitted })
    expect((await receiveMessage({}, dependencies())).status).toBe('accepted')
    permitted = false
    expect((await receiveMessage({}, dependencies())).reason).toBe('receiver-disabled')
    permitted = true
    expect((await receiveMessage({}, dependencies())).status).toBe('duplicate')
    message.expiresAt++
    expect((await receiveMessage({}, dependencies())).reason).toBe('nonce-conflict')
    expect(records.size).toBe(1)
    // Fresh receiver dependencies model process restart, not durable Redis restart.
  })

  it('settlement inconsistency: destination reorg withdraws success until original matching proof returns', () => {
    const confirmed = observeSettlement(beginSettlement(identity), { identity, observedAt: 1, kind: 'source-confirmed' })
    const proof = { independentlyVerified: true, messageId: identity.messageId, destinationChain: identity.destinationChain }
    const delivered = observeSettlement(confirmed, { identity, observedAt: 2, kind: 'destination-verified', destinationProof: proof })
    const invalidated = observeSettlement(delivered, { identity, observedAt: 3, kind: 'reorg',
      reorgProof: { independentlyVerified: true, chain: identity.destinationChain, side: 'destination' } })
    expect(invalidated).toMatchObject({ sourceConfirmed: true, destinationVerified: false, availability: 'unknown' })
    expect(() => observeSettlement(invalidated, { identity, observedAt: 4, kind: 'destination-verified',
      destinationProof: { ...proof, messageId: 'foreign-message' } })).toThrow('Independent')
    const recovered = observeSettlement(invalidated, { identity, observedAt: 5, kind: 'destination-verified', destinationProof: proof })
    expect(recovered).toMatchObject({ identity, status: 'destination-verified', destinationVerified: true })
    expect(invalidated.destinationVerified).toBe(false)
  })
})
