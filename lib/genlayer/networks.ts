import type { Network, NetworkId } from '@/types'

const chainRpcUrl = 'https://rpc.testnet-chain.genlayer.com'
const explorerUrl = 'https://scan.testnet-chain.genlayer.com'
const genesisHash = '0x17d89764d4f4f963158fc4c5e8f2cb670c2837740b35f37081c12860c3df97e4' as const
const faucetUrl = 'https://testnet-faucet.genlayer.foundation'
const bradburyRpc = process.env.NEXT_PUBLIC_BRADBURY_RPC_URL?.trim() ?? ''
const clarkeRpc = process.env.NEXT_PUBLIC_CLARKE_RPC_URL?.trim() ?? ''

// Wallet chain identity and consensus deployment identity are separate.
// Source: https://docs.genlayer.com/developers/networks.md, verified 2026-12-09.
export const NETWORKS: Record<NetworkId, Network> = {
  studionet: {
    id: 'studionet', name: 'Studionet', sdkPreset: 'studionet', chainId: 61999,
    rpcUrl: 'https://studio.genlayer.com/api', chainRpcUrl: 'https://studio.genlayer.com/api',
    explorerUrl: 'https://explorer-studio.genlayer.com', status: 'active', isLive: true,
    writeEnabled: true, deploymentId: 'studionet:consensus-v0.6', resetsExpected: true,
    faucetUrl: 'https://studio.genlayer.com', description: 'Hosted development. Fees and compatibility are checked before signing.',
  },
  'studio-dev': {
    id: 'studio-dev', name: 'Studio development preview', sdkPreset: 'studioDevnet', chainId: 61997,
    rpcUrl: 'https://studio-dev.genlayer.com/api', chainRpcUrl: 'https://studio-dev.genlayer.com/api',
    status: 'preview', isLive: true, writeEnabled: true, deploymentId: 'studio-dev:consensus-v0.6',
    resetsExpected: true, faucetUrl: 'https://studio-dev.genlayer.com',
    description: 'Release preview with separate state. Resets and availability changes are expected.',
  },
  localnet: {
    id: 'localnet', name: 'Localnet', sdkPreset: 'localnet', chainId: 61127,
    rpcUrl: 'http://127.0.0.1:4000/api', chainRpcUrl: 'http://127.0.0.1:4000/api',
    explorerUrl: 'http://localhost:8080', status: 'local', isLive: false, writeEnabled: true,
    deploymentId: 'localnet:consensus-v0.6', resetsExpected: true, faucetUrl: 'http://localhost:8080',
    description: 'A local v0.6-compatible Studio instance. Start and manage it on your computer.',
  },
  'testnet-clarke': {
    id: 'testnet-clarke', name: 'Testnet Clarke', sdkPreset: 'testnetClarke', chainId: 4221,
    rpcUrl: clarkeRpc, chainRpcUrl, explorerUrl, genesisHash, faucetUrl,
    addressManager: '0xA79dA7c238905fD0F10298cD579B0733ad1B1d0E',
    status: clarkeRpc ? 'active' : 'unavailable', isLive: Boolean(clarkeRpc), writeEnabled: Boolean(clarkeRpc),
    deploymentId: '4221:0xa79da7c238905fd0f10298cd579b0733ad1b1d0e', resetsExpected: false,
    unavailableReason: 'A verified Clarke Intelligent Contract node RPC is required. The chain RPC alone is insufficient.',
    description: 'Persistent contract testing on its own consensus deployment, sharing the GenLayer L2.',
  },
  'testnet-bradbury': {
    id: 'testnet-bradbury', name: 'Testnet Bradbury', sdkPreset: 'testnetBradbury', chainId: 4221,
    rpcUrl: bradburyRpc, chainRpcUrl, explorerUrl, genesisHash, faucetUrl,
    addressManager: '0x0192C6C9482251790965B7136352B26234d81d79',
    status: bradburyRpc ? 'preview' : 'unavailable', isLive: Boolean(bradburyRpc), writeEnabled: Boolean(bradburyRpc),
    deploymentId: '4221:0x0192c6c9482251790965b7136352b26234d81d79', resetsExpected: false,
    unavailableReason: 'Configure a qualified Bradbury Phase 3 Intelligent Contract node RPC.',
    description: 'Protocol preview. Its deployment identity must be verified independently of chain ID.',
  },
  'testnet-asimov': {
    id: 'testnet-asimov', name: 'Testnet Asimov', sdkPreset: 'testnetAsimov', chainId: 4221,
    rpcUrl: 'https://rpc-asimov.genlayer.com', chainRpcUrl, explorerUrl: 'https://explorer-asimov.genlayer.com',
    status: 'retired', isLive: false, writeEnabled: false, resetsExpected: false,
    deploymentId: 'asimov:legacy', unavailableReason: 'Historical access only. New transactions are disabled.',
    description: 'Legacy environment retained for historical records and links.',
  },
}

export const DEFAULT_NETWORK: NetworkId = 'studionet'
export const isNetworkId = (value: unknown): value is NetworkId => typeof value === 'string' && Object.hasOwn(NETWORKS, value)
export const getNetwork = (id: NetworkId): Network => NETWORKS[id]
export const getAllNetworks = (): Network[] => Object.values(NETWORKS)
export const getSelectableNetworks = (): Network[] => getAllNetworks().filter(network => network.writeEnabled)
export const getLiveNetworks = (): Network[] => getSelectableNetworks().filter(network => network.isLive)
export const getRegistryNetworks = (): Network[] => getAllNetworks().filter(network => network.id !== 'localnet')
export const UPCOMING_NETWORKS = getAllNetworks().filter(network => network.status === 'unavailable')
export const TOTAL_NETWORK_COUNT = getSelectableNetworks().length

// Transitional adapter for existing screens. New components use semantic tokens.
const neutral = { dot: 'bg-neutral-400', text: 'text-neutral-300', border: 'border-neutral-500', bg: 'bg-neutral-900' }
export const NETWORK_COLOR_CLASSES = Object.fromEntries(getAllNetworks().map(network => [network.id, neutral])) as Record<NetworkId, typeof neutral>
export const NETWORK_COLORS = Object.fromEntries(getAllNetworks().map(network => [network.id, 'neutral'])) as Record<NetworkId, string>
