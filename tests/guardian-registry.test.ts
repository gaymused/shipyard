import { expect, it } from 'vitest'
import { keccak256 } from 'viem'
import { securityContractRegistry, type SecurityContractRevision } from '@/lib/guardian/registry'
import type { ProofReader } from '@/lib/guardian/contract-proof'
const h = (value: string) => `0x${value.repeat(64)}`
function fixture() {
  let time = 100001
  const metadata: SecurityContractRevision = { revision: 1, sourceDigest: h('a'), evidenceReference: 'isolated-evidence',
    independentlyReviewedAt: 99999, expiresAt: 110000,
    policy: { id: 'fixture', version: '1', chain: { chainId: 4221, genesisHash: h('b') }, target: `0x${'1'.repeat(40)}`,
      runtimeHash: keccak256('0x6000'), pinnedBlock: { number: 1n, hash: h('c') }, maxBlockAgeMs: 5000,
      reviewReference: 'independent-fixture-1', topology: { kind: 'direct' } } }
  const reader = (providerId: string): ProofReader => ({ providerId, chainId: async () => 4221,
    block: async number => ({ hash: number === 0n ? h('b') : h('c'), timestamp: 100n }),
    code: async () => '0x6000', storage: async () => h('0') })
  const registry = securityContractRegistry(() => time), readers = [reader('local-a'), reader('local-b')]
  registry.install(metadata)
  return { registry, metadata, readers, setTime: (value: number) => { time = value } }
}
it('qualifies only a reviewed exact identity observation and expires at pinned block freshness', async () => {
  const f = fixture()
  expect(f.registry.inspect('fixture')).toMatchObject({ status: 'unverified', executionEnabled: false })
  expect(await f.registry.observe('fixture', f.readers)).toBe(true)
  expect(f.registry.inspect('fixture')).toMatchObject({ status: 'qualified-observation', executionEnabled: false })
  f.setTime(105000)
  expect(f.registry.inspect('fixture')?.status).toBe('unavailable')
})
it('quarantines observed runtime drift and rejects rollback or reused independent review', async () => {
  const f = fixture()
  f.readers[0].code = async () => '0x6001'
  expect(await f.registry.observe('fixture', f.readers)).toBe(false)
  expect(f.registry.inspect('fixture')?.status).toBe('invalidated')
  f.readers[0].code = async () => '0x6000'
  expect(await f.registry.observe('fixture', f.readers)).toBe(false)
  expect(() => f.registry.install(f.metadata)).toThrow('monotonic')
  expect(() => f.registry.install({ ...f.metadata, revision: 2 })).toThrow('fresh independent')
  f.setTime(100003)
  f.registry.install({ ...f.metadata, revision: 2, independentlyReviewedAt: 100002,
    policy: { ...f.metadata.policy, version: '2', reviewReference: 'independent-fixture-2' } })
  expect(f.registry.inspect('fixture')?.status).toBe('unverified')
  expect(await f.registry.observe('fixture', f.readers)).toBe(true)
})
it('does not convert unavailable reads, wrong chain, caller mutation or Mainnet into qualification', async () => {
  const f = fixture()
  f.metadata.policy.chain.chainId = 42424242
  expect(await f.registry.observe('fixture', f.readers)).toBe(true)
  f.readers[0].chainId = async () => 1
  expect(await f.registry.observe('fixture', f.readers)).toBe(false)
  const g = fixture(); g.readers[0].code = async () => { throw Error('offline') }
  expect(await g.registry.observe('fixture', g.readers)).toBe(false)
  expect(g.registry.inspect('fixture')?.status).toBe('unavailable')
  const snapshot = g.registry.inspect('fixture')!
  snapshot.metadata.policy.chain.chainId = 1
  expect(g.registry.inspect('fixture')?.metadata.policy.chain.chainId).toBe(4221)
})
it('does not let an in-flight matching observation undo a concurrent invalidation', async () => {
  const f = fixture()
  let release!: () => void
  const blocked = new Promise<void>(resolve => { release = resolve })
  const pendingReaders = f.readers.map(reader => ({ ...reader, code: async () => { await blocked; return '0x6000' } }))
  const pending = f.registry.observe('fixture', pendingReaders)
  const mismatch = f.readers.map(reader => ({ ...reader, code: async () => '0x6001' }))
  expect(await f.registry.observe('fixture', mismatch)).toBe(false)
  release()
  expect(await pending).toBe(false)
  expect(f.registry.inspect('fixture')?.status).toBe('invalidated')
})
it('never qualifies a Mainnet policy even with matching supplied readers', async () => {
  const f = fixture(), registry = securityContractRegistry(() => 100001)
  f.metadata.policy.chain.chainId = 42424242
  registry.install(f.metadata)
  for (const reader of f.readers) reader.chainId = async () => 42424242
  expect(await registry.observe('fixture', f.readers)).toBe(false)
  expect(registry.inspect('fixture')).toMatchObject({ status: 'unavailable', executionEnabled: false })
})
