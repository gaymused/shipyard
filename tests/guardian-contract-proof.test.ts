import { expect, it, vi } from 'vitest'
import { keccak256 } from 'viem'
import { verifyContractProof, type ContractProofPolicy, type ProofReader } from '@/lib/guardian/contract-proof'
const hash = (digit: string) => `0x${digit.repeat(64)}`
function fixture() {
  const policy: ContractProofPolicy = { id: 'synthetic-only', version: '1', chain: { chainId: 4221, genesisHash: hash('a') },
    target: `0x${'1'.repeat(40)}`, runtimeHash: keccak256('0x6000'), pinnedBlock: { number: 10n, hash: hash('b') },
    maxBlockAgeMs: 10000, reviewReference: 'local-test-not-live', topology: { kind: 'proxy', implementationSlot: hash('c'),
      implementation: `0x${'2'.repeat(40)}`, implementationRuntimeHash: keccak256('0x6001'), authoritySlot: hash('d'), authorityWord: hash('e') } }
  const reader = (providerId: string): ProofReader => ({ providerId, chainId: vi.fn(async () => 4221),
    block: vi.fn(async number => ({ hash: number === 0n ? hash('a') : hash('b'), timestamp: 100n })),
    code: vi.fn(async address => address === policy.target ? '0x6000' : '0x6001'),
    storage: vi.fn(async (_address, slot) => slot === hash('c') ? `0x${'0'.repeat(24)}${'2'.repeat(40)}` : hash('e')) })
  return { policy, readers: [reader('independent-a-fixture'), reader('independent-b-fixture')], now: 105000 }
}
it('reproduces pinned proxy code, implementation and authority without enabling a route', async () => {
  const f = fixture()
  expect(await verifyContractProof(f.policy, f.readers, f.now)).toMatchObject({ status: 'verified-observation', blockHash: hash('b') })
  expect(f.readers[0].code).toHaveBeenCalledWith(f.policy.target, 10n)
  expect(f.readers[1].storage).toHaveBeenCalledWith(f.policy.target, hash('c'), 10n)
})
it('rejects wrong chain, genesis, runtime, implementation, authority and stale block independently', async () => {
  for (const defect of ['chain', 'genesis', 'runtime', 'implementation', 'authority', 'stale']) {
    const f = fixture()
    const reader = f.readers[1]
    if (defect === 'chain') reader.chainId = async () => 1
    if (defect === 'genesis') reader.block = async () => ({ hash: hash('f'), timestamp: 100n })
    if (defect === 'runtime') reader.code = async () => '0x6002'
    if (defect === 'implementation') reader.storage = async () => hash('f')
    if (defect === 'authority') reader.storage = async (_address, slot) => slot === hash('d') ? hash('f') : `0x${'0'.repeat(24)}${'2'.repeat(40)}`
    if (defect === 'stale') f.now = 200000
    expect((await verifyContractProof(f.policy, f.readers, f.now)).status, defect).toBe('mismatch')
  }
})
it('rejects reorg during reads and duplicate provider identities', async () => {
  const f = fixture(); let reads = 0
  f.readers[1].block = async number => ({ hash: number === 0n ? hash('a') : ++reads === 1 ? hash('b') : hash('f'), timestamp: 100n })
  expect((await verifyContractProof(f.policy, f.readers, f.now)).status).toBe('mismatch')
  f.readers[1].providerId = f.readers[0].providerId
  expect((await verifyContractProof(f.policy, f.readers, f.now)).status).toBe('unavailable')
})
it('fails closed for mainnet, malformed policy and RPC outages', async () => {
  const f = fixture(); f.policy.chain.chainId = 1
  expect((await verifyContractProof(f.policy, f.readers, f.now)).status).toBe('unavailable')
  expect((await verifyContractProof(null as never, [], f.now)).status).toBe('unavailable')
  f.policy.chain.chainId = 4221; f.readers[0].code = async () => { throw new Error('private') }
  expect(JSON.stringify(await verifyContractProof(f.policy, f.readers, f.now))).not.toContain('private')
  expect((await verifyContractProof(f.policy, f.readers, f.now)).status).toBe('unavailable')
})
it('bounds a provider that never answers without accepting one-provider proof', async () => {
  vi.useFakeTimers()
  try {
    const f = fixture(); f.readers[1].chainId = () => new Promise(() => {})
    const pending = verifyContractProof(f.policy, f.readers, f.now)
    await vi.advanceTimersByTimeAsync(5001)
    expect((await pending).status).toBe('unavailable')
  } finally { vi.useRealTimers() }
})
