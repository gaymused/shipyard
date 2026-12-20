import { encodeFunctionData, decodeFunctionResult, isAddress } from 'viem'
import { getSdkChain, resolveSdkChain, deploymentFingerprint, beginSettlementDeploymentCheck, verifySettlementDeployment } from './chains'
import { assertBoundNodeEndpoint, NETWORKS } from './networks'
import { record, rpcRequest } from './rpc'
import type { NetworkId } from '@/types'

const addressManagerAbi = [
  {
    type: 'function',
    name: 'addressManager',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }],
  },
] as const

export interface NetworkCapabilities {
  networkId: NetworkId
  deploymentId: string
  checkedAt: number
  chainId: number
  deploymentFingerprint: string
  feesEnabled: boolean
  feeConfig?: Record<string, unknown>
  protocolVersion?: unknown
  sync?: unknown
}

export function assertSelectedDeployment(
  networkId: NetworkId,
  evidence: NetworkCapabilities,
  previous?: NetworkCapabilities
): void {
  const selected = NETWORKS[networkId]
  if (!evidence || evidence.networkId !== networkId || evidence.chainId !== selected.chainId ||
      evidence.deploymentId !== selected.deploymentId || !evidence.deploymentFingerprint ||
      (previous && evidence.deploymentFingerprint !== previous.deploymentFingerprint)) {
    throw new Error('The consensus deployment does not match the selected environment. Review again.')
  }
}

export function assertDeploymentClient(
  networkId: NetworkId,
  evidence: NetworkCapabilities,
  chain: Parameters<typeof deploymentFingerprint>[0] & { id: number }
): void {
  assertSelectedDeployment(networkId, evidence)
  if (chain.id !== evidence.chainId || (NETWORKS[networkId].addressManager &&
      deploymentFingerprint(chain) !== evidence.deploymentFingerprint)) {
    throw new Error('The client does not match the selected consensus deployment.')
  }
}

export async function verifyNetwork(
  networkId: NetworkId,
  signal?: AbortSignal
): Promise<NetworkCapabilities> {
  signal = signal
    ? AbortSignal.any([signal, AbortSignal.timeout(15_000)])
    : AbortSignal.timeout(15_000)
  const network = NETWORKS[networkId]
  if (network.rpcUrl || network.addressManager) assertBoundNodeEndpoint(network)
  if (network.status === 'retired' || !network.rpcUrl)
    throw new Error(
      network.unavailableReason ?? 'New transactions are unavailable on this environment.'
    )
  const chainId = await rpcRequest(network.rpcUrl, 'eth_chainId', [], signal)
  if (typeof chainId !== 'string' || Number(BigInt(chainId)) !== network.chainId)
    throw new Error('RPC chain identity does not match the selected environment.')
  const block = await rpcRequest(network.rpcUrl, 'eth_blockNumber', [], signal)
  if (typeof block !== 'string' || !/^0x[0-9a-f]+$/i.test(block))
    throw new Error('RPC did not return a valid current block.')
  if (network.addressManager) {
    const genesis = record(
      await rpcRequest(network.rpcUrl, 'eth_getBlockByNumber', ['0x0', false], signal)
    )
    if (genesis.hash !== network.genesisHash)
      throw new Error('RPC genesis does not match the supported GenLayer chain.')
    const settlementSnapshot = await beginSettlementDeploymentCheck(networkId, block, signal)
    const chain = await resolveSdkChain(networkId, true, block, signal)
    if (!chain.consensusDataContract?.address)
      throw new Error('The SDK has no consensus deployment for this environment.')
    const result = await rpcRequest(
      network.rpcUrl,
      'eth_call',
      [
        {
          to: chain.consensusDataContract.address,
          data: encodeFunctionData({ abi: addressManagerAbi, functionName: 'addressManager' }),
        },
        block,
      ],
      signal
    )
    if (typeof result !== 'string' || !/^0x[0-9a-f]+$/i.test(result))
      throw new Error('Consensus deployment could not be verified.')
    const manager = decodeFunctionResult({
      abi: addressManagerAbi,
      functionName: 'addressManager',
      data: result as `0x${string}`,
    })
    if (!isAddress(manager) || manager.toLowerCase() !== network.addressManager.toLowerCase())
      throw new Error(
        'The SDK and RPC point to a different consensus deployment. Update the compatibility manifest before signing.'
      )
    const code = await rpcRequest(network.rpcUrl, 'eth_getCode', [manager, block], signal)
    if (typeof code !== 'string' || code === '0x')
      throw new Error('The expected AddressManager is not deployed at this endpoint.')
    const sync = await rpcRequest(network.rpcUrl, 'gen_syncing', [], signal)
    const syncing = record(sync)
    // gen_protocolVersion is reserved and returns -32004 on current nodes.
    // gen_syncing, deployment identity, and the supported SDK establish readiness.
    if (
      typeof syncing.blocksBehind !== 'number' ||
      !Number.isSafeInteger(syncing.blocksBehind) ||
      syncing.blocksBehind < 0
    )
      throw new Error('The node did not expose a verifiable GenVM sync status.')
    if (syncing.blocksBehind > 0)
      throw new Error('The Intelligent Contract node is still syncing. Retry when it is ready.')
    await verifySettlementDeployment(networkId, chain, block, settlementSnapshot, signal)
    return {
      networkId,
      deploymentId: network.deploymentId,
      deploymentFingerprint: deploymentFingerprint(chain),
      checkedAt: Date.now(),
      chainId: network.chainId,
      feesEnabled: true,
      sync,
    }
  }
  // The existence of this RPC identifies the v0.6-compatible Studio line.
  // Network errors are never interpreted as an older or gasless Studio.
  const config = record(await rpcRequest(network.rpcUrl, 'sim_getFeeConfig', [], signal))
  if (typeof config.enabled !== 'boolean')
    throw new Error(
      'The Studio fee capability could not be verified. Use a v0.6-compatible instance.'
    )
  return {
    networkId,
    deploymentId: network.deploymentId,
    deploymentFingerprint: deploymentFingerprint(getSdkChain(networkId)),
    checkedAt: Date.now(),
    chainId: network.chainId,
    feesEnabled: config.enabled,
    feeConfig: config,
  }
}
