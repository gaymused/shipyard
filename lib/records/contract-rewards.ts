import 'server-only'
import { isAddress } from 'viem'
import type { NetworkId } from '@/types'
import { createReadClient, checkedAddress } from '@/lib/genlayer/client'
import { readEnvironmentIdentity } from '@/lib/genlayer/environment'
import { readWithDeadline } from '@/lib/genlayer/deadline'
type Target = { network: NetworkId; environmentId: string; address: string }
type Dependencies = { reader: typeof createReadClient; identity: typeof readEnvironmentIdentity }
const exact = (value: unknown): value is bigint =>
  typeof value === 'bigint' && value >= 0n && value < 2n ** 256n
export async function inspectContractRewards(
  target: Target,
  overrides: Partial<Dependencies> = {}
) {
  const dependencies = { reader: createReadClient, identity: readEnvironmentIdentity, ...overrides }
  const unavailable = (reason: string) => ({
    status: 'unavailable',
    checkedAt: new Date().toISOString(),
    reason
  })
  try {
    if ((await dependencies.identity(target.network)) !== target.environmentId)
      return unavailable('The recorded environment changed. No reward amount is inferred.')
    const client = await dependencies.reader(target.network),
      contract = checkedAddress(target.address)
    const nft = await readWithDeadline(() => client.getContractNft({ contract }))
    if (!nft) {
      if ((await dependencies.identity(target.network)) !== target.environmentId)
        return unavailable('The environment changed during inspection.')
      return {
        status: 'no-nft',
        checkedAt: new Date().toISOString(),
        reason:
          'The current supported contract lookup returned no NFT for this exact contract. This does not establish eligibility on another deployment.'
      }
    }
    if (
      !exact(nft.nftId) ||
      nft.nftId === 0n ||
      !isAddress(nft.owner) ||
      nft.contract.toLowerCase() !== contract.toLowerCase() ||
      !exact(nft.lastClaimedEpoch)
    )
      return unavailable('The runtime returned an unsupported contract-NFT record.')
    const [fees, inflation] = await Promise.all([
      readWithDeadline(() => client.getClaimableRewardsFromFees({ nftId: nft.nftId })),
      readWithDeadline(() =>
        client.getClaimableRewardsFromInflation({ nftId: nft.nftId, numberOfEpochsToClaim: 50n })
      )
    ])
    const after = await readWithDeadline(() => client.getContractNft({ contract }))
    if (
      !after ||
      after.nftId !== nft.nftId ||
      after.owner.toLowerCase() !== nft.owner.toLowerCase() ||
      after.lastClaimedEpoch !== nft.lastClaimedEpoch ||
      !exact(fees) ||
      !exact(inflation) ||
      (await dependencies.identity(target.network)) !== target.environmentId
    )
      return unavailable(
        'The NFT, owner, epoch or environment changed, or supported amounts were unavailable. Inspect again before relying on a value.'
      )
    return {
      status: 'observed',
      checkedAt: new Date().toISOString(),
      network: target.network,
      environmentId: target.environmentId,
      contract: target.address,
      nftId: nft.nftId.toString(),
      owner: nft.owner,
      feeRewardsAtomic: fees.toString(),
      inflationRewardsAtomic: inflation.toString(),
      lastClaimedEpoch: nft.lastClaimedEpoch.toString(),
      maximumEpochsInspected: 50,
      scope:
        'Read-only current test/development-network observations. No claim transaction is prepared or submitted. Amounts are not fiat revenue, guaranteed rewards, or proof of eligibility on another network.'
    }
  } catch {
    return unavailable(
      'Supported contract-NFT reward reads are unavailable on this recorded deployment. No amount or earnings eligibility is inferred.'
    )
  }
}
