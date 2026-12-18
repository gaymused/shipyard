import { chains } from 'genlayer-js'
import { assertBoundNodeEndpoint, NETWORKS } from './networks'
import type { NetworkId } from '@/types'
import { encodeFunctionData, decodeFunctionResult, isAddress, parseAbi, zeroAddress } from 'viem'
import { rpcRequest } from './rpc'

export function getSdkChain(networkId: NetworkId) {
  const network = NETWORKS[networkId]
  const preset = chains[network.sdkPreset]
  return {
    ...preset,
    rpcUrls: { default: { http: [network.rpcUrl || network.chainRpcUrl] } },
  }
}

const managerAbi = parseAbi(['function getAddress(string key) view returns (address)'])
const registryKeys = {
  consensusMainContract: 'ConsensusMain',
  consensusDataContract: 'ConsensusData',
  stakingContract: 'Staking',
  feeManagerContract: 'FeeManager',
  roundsStorageContract: 'RoundsStorage',
  appealsContract: 'Appeals',
} as const
type ResolvedChain = ReturnType<typeof getSdkChain>
const cache = new Map<NetworkId, { checkedAt: number; chain: ResolvedChain }>()

export async function resolveSdkChain(
  networkId: NetworkId,
  force = false,
  blockTag = 'latest',
  signal?: AbortSignal
): Promise<ResolvedChain> {
  const network = NETWORKS[networkId]
  const base = getSdkChain(networkId)
  if (!network.addressManager) return base
  assertBoundNodeEndpoint(network)
  const cached = cache.get(networkId)
  if (!force && blockTag === 'latest' && cached &&
      cached.chain.rpcUrls.default.http[0] === network.rpcUrl &&
      Date.now() - cached.checkedAt < 10_000) return cached.chain
  signal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(15_000)])
    : AbortSignal.timeout(15_000)
  if (blockTag === 'latest') {
    const snapshot = await rpcRequest(network.rpcUrl, 'eth_blockNumber', [], signal)
    if (typeof snapshot !== 'string' || !/^0x[0-9a-f]+$/i.test(snapshot))
      throw new Error('A deployment snapshot could not be established.')
    blockTag = snapshot
  }
  const addresses = {} as Record<keyof typeof registryKeys, `0x${string}`>
  // Resolve deployment addresses at one snapshot. Preserve the matching SDK ABI.
  for (const [field, key] of Object.entries(registryKeys) as Array<
    [keyof typeof registryKeys, string]
  >) {
    const encoded = await rpcRequest(
      network.rpcUrl,
      'eth_call',
      [
        {
          to: network.addressManager,
          data: encodeFunctionData({ abi: managerAbi, functionName: 'getAddress', args: [key] }),
        },
        blockTag,
      ],
      signal
    )
    if (typeof encoded !== 'string' || !/^0x[0-9a-f]+$/i.test(encoded))
      throw new Error(`The registry did not return ${key}.`)
    const address = decodeFunctionResult({
      abi: managerAbi,
      functionName: 'getAddress',
      data: encoded as `0x${string}`,
    })
    if (!isAddress(address) || address === zeroAddress || !base[field])
      throw new Error(`The selected SDK cannot resolve a compatible ${key} deployment.`)
    addresses[field] = address
  }
  const resolved = {
    ...base,
    consensusMainContract: base.consensusMainContract
      ? { ...base.consensusMainContract, address: addresses.consensusMainContract }
      : null,
    consensusDataContract: base.consensusDataContract
      ? { ...base.consensusDataContract, address: addresses.consensusDataContract }
      : null,
    stakingContract: base.stakingContract
      ? { ...base.stakingContract, address: addresses.stakingContract }
      : null,
    feeManagerContract: base.feeManagerContract
      ? { ...base.feeManagerContract, address: addresses.feeManagerContract }
      : null,
    roundsStorageContract: base.roundsStorageContract
      ? { ...base.roundsStorageContract, address: addresses.roundsStorageContract }
      : null,
    appealsContract: base.appealsContract
      ? { ...base.appealsContract, address: addresses.appealsContract }
      : null,
  }
  cache.set(networkId, { checkedAt: Date.now(), chain: resolved })
  return resolved
}

export function deploymentFingerprint(chain: Pick<ResolvedChain, keyof typeof registryKeys>): string {
  return Object.keys(registryKeys)
    .map((key) => chain[key as keyof typeof registryKeys]?.address.toLowerCase() ?? '')
    .join(':')
}
