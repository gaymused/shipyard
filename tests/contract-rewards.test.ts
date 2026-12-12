import { describe, expect, it, vi } from 'vitest'
import type { GenLayerClient } from '@/lib/genlayer/client'
import { inspectContractRewards } from '@/lib/records/contract-rewards'
const target = {
  network: 'studionet' as const,
  environmentId: 'studionet:original',
  address: '0x' + 'a'.repeat(40)
}
const nft = {
  nftId: 7n,
  contract: target.address as `0x${string}`,
  owner: ('0x' + 'b'.repeat(40)) as `0x${string}`,
  claimableRewards: 0n,
  lastClaimedEpoch: 2n
}
function fixture() {
  const client = {
    getContractNft: vi.fn().mockResolvedValue(nft),
    getClaimableRewardsFromFees: vi.fn().mockResolvedValue(9007199254740993001n),
    getClaimableRewardsFromInflation: vi.fn().mockResolvedValue(4n)
  }
  return {
    client,
    reader: vi.fn(async () => client as unknown as GenLayerClient),
    identity: vi.fn().mockResolvedValue(target.environmentId)
  }
}
describe('deployment-qualified contract NFT visibility', () => {
  it('uses the installed per-contract SDK lookup and preserves exact amounts without preparing claims', async () => {
    const deps = fixture(),
      result = await inspectContractRewards(target, deps)
    expect(result).toMatchObject({
      status: 'observed',
      nftId: '7',
      owner: nft.owner,
      feeRewardsAtomic: '9007199254740993001',
      inflationRewardsAtomic: '4',
      maximumEpochsInspected: 50
    })
    expect(deps.client.getContractNft).toHaveBeenCalledWith({ contract: expect.any(String) })
    expect(deps.client.getClaimableRewardsFromInflation).toHaveBeenCalledWith({
      nftId: 7n,
      numberOfEpochsToClaim: 50n
    })
    expect(Object.keys(deps.client).some((key) => key.startsWith('claim'))).toBe(false)
  })
  it('distinguishes a supported empty NFT lookup from unavailable rewards and never invents zero', async () => {
    const none = fixture()
    none.client.getContractNft.mockResolvedValue(null)
    expect(await inspectContractRewards(target, none)).toMatchObject({ status: 'no-nft' })
    expect(none.client.getClaimableRewardsFromFees).not.toHaveBeenCalled()
    const failed = fixture()
    failed.client.getContractNft.mockRejectedValue(new Error('private RPC diagnostic'))
    const result = await inspectContractRewards(target, failed)
    expect(result).toMatchObject({ status: 'unavailable' })
    expect(JSON.stringify(result)).not.toContain('private RPC diagnostic')
    expect(result).not.toHaveProperty('feeRewardsAtomic')
  })
  it('rejects identity changes, negative amounts, and NFT ownership changes during inspection', async () => {
    const reset = fixture()
    reset.identity.mockResolvedValue('replacement')
    expect((await inspectContractRewards(target, reset)).status).toBe('unavailable')
    expect(reset.reader).not.toHaveBeenCalled()
    const changed = fixture()
    changed.client.getContractNft
      .mockResolvedValueOnce(nft)
      .mockResolvedValueOnce({ ...nft, owner: target.address })
    expect((await inspectContractRewards(target, changed)).status).toBe('unavailable')
    const invalid = fixture()
    invalid.client.getClaimableRewardsFromFees.mockResolvedValue(-1n)
    expect((await inspectContractRewards(target, invalid)).status).toBe('unavailable')
    const after = fixture()
    after.identity.mockResolvedValueOnce(target.environmentId).mockResolvedValueOnce('replacement')
    expect((await inspectContractRewards(target, after)).status).toBe('unavailable')
  })
})
