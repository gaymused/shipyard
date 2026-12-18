import { expect, it, vi } from 'vitest'
import { keccak256 } from 'viem'
import { verifyContractProof, type ContractProofPolicy, type ProofReader } from '@/lib/guardian/contract-proof'

it('does not certify an observation that expires while provider reads are running', async () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(100_000)
    const blockHash = `0x${'b'.repeat(64)}`
    const genesisHash = `0x${'a'.repeat(64)}`
    const policy: ContractProofPolicy = {
      id: 'synthetic-clock-only', version: '1', reviewReference: 'synthetic-not-real-provider-independence',
      chain: { chainId: 61127, genesisHash }, target: `0x${'1'.repeat(40)}`,
      runtimeHash: keccak256('0x6000'), pinnedBlock: { number: 1n, hash: blockHash },
      maxBlockAgeMs: 1000, topology: { kind: 'direct' },
    }
    const reader = (providerId: string): ProofReader => ({
      providerId, chainId: async () => 61127,
      block: async number => ({ hash: number === 0n ? genesisHash : blockHash, timestamp: 100n }),
      code: async () => { await new Promise(resolve => setTimeout(resolve, 2000)); return '0x6000' },
      storage: async () => { throw new Error('Direct topology never reads storage.') },
    })
    const pending = verifyContractProof(policy, [reader('synthetic-a'), reader('synthetic-b')])
    await vi.advanceTimersByTimeAsync(2001)
    expect((await pending).status).not.toBe('verified-observation')
  } finally { vi.useRealTimers() }
})
