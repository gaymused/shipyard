import { chains } from 'genlayer-js'
import { assertBoundNodeEndpoint, BLOCKCHAINS, NETWORKS } from './networks'
import type { NetworkId } from '@/types'
import { encodeFunctionData, decodeFunctionResult, isAddress, parseAbi, zeroAddress } from 'viem'
import { record, rpcRequest } from './rpc'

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
  const useCache = !force && blockTag === 'latest'
  const cached = cache.get(networkId)
  if (useCache && cached &&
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
  const resolved = await resolveDeploymentAt(base, network.addressManager, network.rpcUrl, blockTag, signal)
  if (useCache) cache.set(networkId, { checkedAt: Date.now(), chain: resolved })
  return resolved
}

async function resolveDeploymentAt(
  base: ResolvedChain,
  addressManager: string,
  endpoint: string,
  blockTag: string,
  signal: AbortSignal,
): Promise<ResolvedChain> {
  const addresses = {} as Record<keyof typeof registryKeys, `0x${string}`>
  // Resolve deployment addresses at one snapshot. Preserve the matching SDK ABI.
  for (const [field, key] of Object.entries(registryKeys) as Array<
    [keyof typeof registryKeys, string]
  >) {
    const encoded = await rpcRequest(
      endpoint,
      'eth_call',
      [
        {
          to: addressManager,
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
  return {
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
}

/** Corroborate the IC node's EVM observations against the fixed chain RPC.
 * The shared chain ID cannot identify the selected consensus deployment. */
export async function beginSettlementDeploymentCheck(
  networkId: NetworkId,
  blockTag: string,
  signal: AbortSignal,
) {
  const network = NETWORKS[networkId]
  const settlement = BLOCKCHAINS['genlayer-testnet']
  if (!network.addressManager || network.chainRpcUrl !== settlement.rpcUrl ||
      network.chainId !== settlement.chainId || network.genesisHash !== settlement.genesisHash)
    throw new Error('No matching settlement chain is configured for this deployment.')
  assertBoundNodeEndpoint(network)
  const [chainId, genesis, settlementBlock, nodeBlock] = await Promise.all([
    rpcRequest(settlement.rpcUrl, 'eth_chainId', [], signal),
    rpcRequest(settlement.rpcUrl, 'eth_getBlockByNumber', ['0x0', false], signal),
    rpcRequest(settlement.rpcUrl, 'eth_getBlockByNumber', [blockTag, false], signal),
    rpcRequest(network.rpcUrl, 'eth_getBlockByNumber', [blockTag, false], signal),
  ])
  const canonical = record(settlementBlock)
  const observed = record(nodeBlock)
  if (chainId !== `0x${settlement.chainId.toString(16)}` || record(genesis).hash !== settlement.genesisHash ||
      typeof canonical.hash !== 'string' || !/^0x[0-9a-f]{64}$/i.test(canonical.hash) ||
      /^0x0+$/.test(canonical.hash) || canonical.number !== blockTag || observed.number !== blockTag ||
      canonical.hash !== observed.hash)
    throw new Error('The IC node does not agree with the selected settlement chain snapshot.')
  return canonical.hash
}

export async function verifySettlementDeployment(
  networkId: NetworkId,
  nodeChain: ResolvedChain,
  blockTag: string,
  initialHash: string,
  signal: AbortSignal,
) {
  const network = NETWORKS[networkId]
  const settlement = BLOCKCHAINS['genlayer-testnet']
  if (!network.addressManager) throw new Error('A consensus deployment is required.')
  const chain = await resolveDeploymentAt(getSdkChain(networkId), network.addressManager, settlement.rpcUrl, blockTag, signal)
  if (deploymentFingerprint(chain) !== deploymentFingerprint(nodeChain))
    throw new Error('The IC node does not agree with the consensus deployment on the settlement chain.')
  // Recheck the same pinned block after reading the deployment registry.
  const final = await Promise.all([settlement.rpcUrl, network.rpcUrl].map(async endpoint =>
    record(await rpcRequest(endpoint, 'eth_getBlockByNumber', [blockTag, false], signal))))
  if (final.some(block => block.number !== blockTag || block.hash !== initialHash))
    throw new Error('The settlement chain snapshot changed during deployment verification.')
}

export function deploymentFingerprint(chain: Pick<ResolvedChain, keyof typeof registryKeys>): string {
  return Object.keys(registryKeys)
    .map((key) => chain[key as keyof typeof registryKeys]?.address.toLowerCase() ?? '')
    .join(':')
}
