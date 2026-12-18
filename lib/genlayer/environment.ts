import { sha256, toHex } from 'viem'
import type { NetworkId } from '@/types'
import { NETWORKS } from './networks'
import { assertSelectedDeployment, verifyNetwork, type NetworkCapabilities } from './capabilities'
import { record, rpcRequest } from './rpc'

/** Identical identity framing is used by receipt records and interactive actions. */
export function environmentIdentity(network: NetworkId, fingerprint: string, genesis: string) {
  if (!/^0x[0-9a-f]{64}$/i.test(genesis))
    throw new Error('The current environment genesis identity is unavailable.')
  return `${network}:${sha256(toHex(`${NETWORKS[network].deploymentId}\n${fingerprint}\n${genesis.toLowerCase()}`))}`
}

export async function readEnvironmentIdentity(
  network: NetworkId,
  capabilities?: NetworkCapabilities,
  signal?: AbortSignal
): Promise<string> {
  const verified = capabilities ?? (await verifyNetwork(network, signal))
  assertSelectedDeployment(network, verified)
  const genesis = record(
    await rpcRequest(NETWORKS[network].rpcUrl, 'eth_getBlockByNumber', ['0x0', false], signal)
  )
  if (typeof genesis.hash !== 'string' ||
      (NETWORKS[network].genesisHash && genesis.hash !== NETWORKS[network].genesisHash))
    throw new Error('The current environment identity is unavailable.')
  return environmentIdentity(network, verified.deploymentFingerprint, genesis.hash)
}

export async function assertEnvironmentIdentity(network: NetworkId, expected?: string) {
  if (expected && (await readEnvironmentIdentity(network)) !== expected)
    throw new Error(
      'This environment changed or reset. Reload the application and review its deployment before continuing.'
    )
}
