import type { Network, NetworkId } from '@/types'

const chainRpcUrl = 'https://rpc.testnet-chain.genlayer.com'
const explorerUrl = 'https://scan.testnet-chain.genlayer.com'
const genesisHash = '0x17d89764d4f4f963158fc4c5e8f2cb670c2837740b35f37081c12860c3df97e4' as const
const faucetUrl = 'https://testnet-faucet.genlayer.foundation'
const bradburyRpc = process.env.NEXT_PUBLIC_BRADBURY_RPC_URL?.trim() ?? ''
const clarkeRpc = process.env.NEXT_PUBLIC_CLARKE_RPC_URL?.trim() ?? ''

export const TEST_DEPLOYMENT_NODE_URLS = {
  'testnet-clarke': 'https://rpc.clarke.genlayer.com',
  'testnet-bradbury': 'https://rpc.bradbury.genlayer.com',
} as const

export function assertBoundNodeEndpoint(network: Network) {
  if (network.id !== 'testnet-clarke' && network.id !== 'testnet-bradbury') return
  if (![TEST_DEPLOYMENT_NODE_URLS[network.id], `${TEST_DEPLOYMENT_NODE_URLS[network.id]}/`].includes(network.rpcUrl))
    throw new Error('No deployment-specific Intelligent Contract node is configured for this environment.')
}

// Wallet chain identity and consensus deployment identity are separate.
// Source: https://docs.genlayer.com/developers/networks.md, verified 2026-12-09.
export const NETWORKS: Record<NetworkId, Network> = {
  studionet: {
    id: 'studionet', name: 'Studionet', sdkPreset: 'studionet', chainId: 61999,
    rpcUrl: 'https://studio.genlayer.com/api', chainRpcUrl: 'https://studio.genlayer.com/api',
    explorerUrl: 'https://explorer-studio.genlayer.com', status: 'active', isLive: true,
    writeEnabled: true, appContractReadsEnabled: true, deploymentId: 'studionet:consensus-v0.6', resetsExpected: true,
    faucetUrl: 'https://studio.genlayer.com', description: 'Hosted development. Fees and compatibility are checked before signing.',
  },
  'studio-dev': {
    id: 'studio-dev', name: 'Studio development preview', sdkPreset: 'studioDevnet', chainId: 61997,
    rpcUrl: 'https://studio-dev.genlayer.com/api', chainRpcUrl: 'https://studio-dev.genlayer.com/api',
    explorerUrl: 'https://explorer-studio-dev.genlayer.com',
    status: 'preview', isLive: true, writeEnabled: true, appContractReadsEnabled: true, deploymentId: 'studio-dev:consensus-v0.6',
    resetsExpected: true, faucetUrl: 'https://studio-dev.genlayer.com',
    description: 'Release preview with separate state. Resets and availability changes are expected.',
  },
  localnet: {
    id: 'localnet', name: 'Localnet', sdkPreset: 'localnet', chainId: 61127,
    rpcUrl: 'http://127.0.0.1:4000/api', chainRpcUrl: 'http://127.0.0.1:4000/api',
    explorerUrl: 'http://localhost:8080', status: 'local', isLive: false, writeEnabled: true, appContractReadsEnabled: true,
    deploymentId: 'localnet:consensus-v0.6', resetsExpected: true, faucetUrl: 'http://localhost:8080',
    description: 'A local v0.6-compatible Studio instance. Start and manage it on your computer.',
  },
  'testnet-clarke': {
    id: 'testnet-clarke', name: 'Testnet Clarke', sdkPreset: 'testnetClarke', chainId: 4221,
    rpcUrl: clarkeRpc, chainRpcUrl, explorerUrl, genesisHash, faucetUrl,
    addressManager: '0xA79dA7c238905fD0F10298cD579B0733ad1B1d0E',
    status: 'unavailable', isLive: false, writeEnabled: false,
    deploymentId: '4221:0xa79da7c238905fd0f10298cd579b0733ad1b1d0e', resetsExpected: false,
    unavailableReason: 'Clarke deployment, fee review and writes require separately qualified runtime, wallet and settlement evidence.',
    description: 'Persistent contract testing on its own consensus deployment, sharing the GenLayer L2.',
  },
  'testnet-bradbury': {
    id: 'testnet-bradbury', name: 'Testnet Bradbury', sdkPreset: 'testnetBradbury', chainId: 4221,
    rpcUrl: bradburyRpc, chainRpcUrl, explorerUrl, genesisHash, faucetUrl,
    addressManager: '0x0192C6C9482251790965B7136352B26234d81d79',
    status: 'unavailable', isLive: false, writeEnabled: false,
    deploymentId: '4221:0x0192c6c9482251790965b7136352b26234d81d79', resetsExpected: false,
    unavailableReason: 'Bradbury Phase 3 deployment, fee review and writes require runtime, wallet and settlement qualification plus browser-compatible node access.',
    description: 'Protocol preview. Its deployment identity must be verified independently of chain ID.',
  },
  'testnet-asimov': {
    id: 'testnet-asimov', name: 'Testnet Asimov', sdkPreset: 'testnetAsimov', chainId: 4221,
    rpcUrl: 'https://rpc-asimov.genlayer.com', chainRpcUrl: 'https://rpc-asimov.genlayer.com',
    explorerUrl: 'https://explorer-asimov.genlayer.com',
    status: 'retired', isLive: false, writeEnabled: false, resetsExpected: false,
    deploymentId: 'asimov:legacy', unavailableReason: 'Historical access only. New transactions are disabled.',
    description: 'Legacy environment retained for historical records and links.',
  },
}

export const DEFAULT_NETWORK: NetworkId = 'studionet'

// Blockchain reads are independent of SDK deployment/signing presets.
export const BLOCKCHAINS = {
  'genlayer-testnet': {
    id: 'genlayer-testnet', name: 'GenLayer testnet chain', environment: 'testnet',
    chainId: 4221, rpcUrl: chainRpcUrl, explorerUrl,
    nativeCurrency: { name: 'GEN', symbol: 'GEN', decimals: 18 }, genesisHash,
    genesisProvenance: 'official-and-observed', source: 'https://docs.genlayer.com/developers/networks',
    settlementCheckpoint: {
      height: '0x11c21d',
      hash: '0xd9b05ffa00be94532cf791ee9eaf0bfa4c161eb993ef8d1bb9fe489bacf6f038',
      sendRoot: '0x5a950017a9dc9ef10d234c38daafefe925a6988ea50b00c873f3352a87047a5e',
      verifiedAt: '2026-12-20',
      confirmationUrl: 'https://sepolia.etherscan.io/tx/0x04eadf473fbcb7d54b120bfef8493dcbddd2532f9d44d7bcd61add3811196fa4',
    },
  },
  'genlayer-mainnet': {
    id: 'genlayer-mainnet', name: 'GenLayer Chain mainnet', environment: 'mainnet',
    chainId: 42424242, rpcUrl: 'https://rpc.chain.genlayer.com', explorerUrl: 'https://scan.chain.genlayer.com',
    nativeCurrency: { name: 'GEN', symbol: 'GEN', decimals: 18 },
    genesisHash: '0xbd18399bbf15d4021ed40eabc6ef5ff00ee4dd94e0543fd5b653cfc659817b68',
    genesisProvenance: 'observed-awaiting-independent-verification', source: 'https://docs.genlayer.com/gen-token',
    settlementCheckpoint: {
      height: '0xc0f7',
      hash: '0xe59c37e14646a8e8690ddfa67240b3173da544876c6d6e01195a65d9bb2dd278',
      sendRoot: '0x427c4ea88b5f1ce802843a6401c24a6fb4c88e356dba93bd0b9695601bdcf39a',
      verifiedAt: '2026-12-20',
      confirmationUrl: 'https://etherscan.io/tx/0x8b56a5372aee575e55dd02bae610c0b91fa16af5422c0403b12328c0a51d09f6',
    },
  },
} as const
export type BlockchainId = keyof typeof BLOCKCHAINS
export const isBlockchainId = (value: unknown): value is BlockchainId =>
  typeof value === 'string' && Object.hasOwn(BLOCKCHAINS, value)

// Static metadata from the fixed public blockchain entry. No wallet RPC is invoked.
function mainnetWalletMetadata() {
  const mainnet = BLOCKCHAINS['genlayer-mainnet']
  return {
    chainId: `0x${mainnet.chainId.toString(16)}`,
    chainName: mainnet.name,
    nativeCurrency: { ...mainnet.nativeCurrency },
    rpcUrls: [mainnet.rpcUrl],
    blockExplorerUrls: [mainnet.explorerUrl],
  }
}

/** Explicit projection. Configuration URLs and SDK internals never cross this boundary. */
export function getPublicNetworkCatalog() {
  return {
    blockchains: Object.values(BLOCKCHAINS).map(({ rpcUrl: _rpc, ...chain }) => ({
      ...chain, information: 'verified' as const, blockchainReads: 'unverified' as const,
      executionEnabled: false, evidenceDate: '2026-12-16',
      walletMetadata: chain.id === 'genlayer-mainnet' ? mainnetWalletMetadata() : null,
      limitations: chain.environment === 'mainnet'
        ? 'The RPC must match an independently corroborated historical Ethereum checkpoint. Genesis and current balances remain endpoint observations. Mainnet execution is disabled.'
        : 'The RPC must match a corroborated historical Ethereum Sepolia checkpoint. Current balances remain endpoint observations. Intelligent Contract execution is disabled.',
    })),
    deployments: getAllNetworks().map(network => ({
      id: network.id, name: network.name, chainId: network.chainId,
      blockchainId: network.id === 'testnet-clarke' || network.id === 'testnet-bradbury' ? 'genlayer-testnet' : network.id,
      deploymentId: network.deploymentId, addressManager: network.addressManager,
      status: network.status, resetsExpected: network.resetsExpected,
      description: network.description, explorerUrl: network.explorerUrl,
      // Legacy availability is not qualification for the new product.
      intelligentContractReads: 'unverified' as const, executionEnabled: false,
    })),
  }
}

export function getPublicLegacyNetworks() {
  return getAllNetworks().map(({ rpcUrl: _rpc, ...network }) => ({
    ...network,
    // Preserve public hosted endpoints; never serialize configured node URLs.
    rpcUrl: network.addressManager ? '' : NETWORKS[network.id].rpcUrl,
  }))
}
export const isNetworkId = (value: unknown): value is NetworkId => typeof value === 'string' && Object.hasOwn(NETWORKS, value)
export function assertExecutionNetwork(id: unknown): asserts id is NetworkId {
  if (!isNetworkId(id) || !NETWORKS[id].writeEnabled)
    throw new Error('Transaction execution is unavailable on this environment.')
}
export const getNetwork = (id: NetworkId): Network => NETWORKS[id]
export const getAllNetworks = (): Network[] => Object.values(NETWORKS)
export const getContractReadNetworks = (): Network[] => getAllNetworks().filter(network => !contractReadBlocker(network))
export function contractReadBlocker(network: Network): string | null {
  if (network.status === 'retired') return network.unavailableReason ?? 'This environment is retained for historical records.'
  if (network.addressManager) {
    try { assertBoundNodeEndpoint(network) }
    catch { return `${network.name} contract reads require an approved deployment-specific Intelligent Contract endpoint. Shared-chain balances and explorer links are available from Networks.` }
  }
  return network.appContractReadsEnabled === true ? null : `${network.name} contract reads are pending runtime qualification.`
}
export const getSelectableNetworks = (): Network[] => getAllNetworks().filter(network => network.writeEnabled)
export const getLiveNetworks = (): Network[] => getSelectableNetworks().filter(network => network.isLive)
export const getRegistryNetworks = (): Network[] => getAllNetworks().filter(network => network.id !== 'localnet')
export const UPCOMING_NETWORKS = getAllNetworks().filter(network => network.status === 'unavailable')
export const TOTAL_NETWORK_COUNT = getSelectableNetworks().length

// Transitional adapter for existing screens. New components use semantic tokens.
const neutral = { dot: 'bg-neutral-400', text: 'text-neutral-300', border: 'border-neutral-500', bg: 'bg-neutral-900' }
export const NETWORK_COLOR_CLASSES = Object.fromEntries(getAllNetworks().map(network => [network.id, neutral])) as Record<NetworkId, typeof neutral>
export const NETWORK_COLORS = Object.fromEntries(getAllNetworks().map(network => [network.id, 'neutral'])) as Record<NetworkId, string>
