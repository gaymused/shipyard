import { cookieStorage, createStorage, http, type Config } from 'wagmi'
import { injected } from '@wagmi/core'
import { WagmiAdapter } from '@reown/appkit-adapter-wagmi'
import { defineChain } from 'viem'
import { NETWORKS } from './genlayer/networks'

function walletChain(id: keyof typeof NETWORKS) {
  const network = NETWORKS[id]
  return defineChain({
    id: network.chainId,
    name: network.name,
    nativeCurrency: { name: 'GEN', symbol: 'GEN', decimals: 18 },
    rpcUrls: { default: { http: [network.chainRpcUrl] } },
    ...(network.explorerUrl
      ? { blockExplorers: { default: { name: 'Explorer', url: network.explorerUrl } } }
      : {}),
    testnet: true
  })
}

export const bradbury = { ...walletChain('testnet-bradbury'), name: 'GenLayer testnet chain' }
export const studionet = walletChain('studionet')
export const studioDevnet = walletChain('studio-dev')
export const localnet = walletChain('localnet')
export const walletProjectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim() ?? ''
export const walletNetworks = [studionet, studioDevnet, localnet, bradbury] as const
const adapters = new WeakMap<Config, WagmiAdapter>()
export const getWalletAdapter = (config: Config) => adapters.get(config)

// EIP-6963 discovers installed wallets without bundling each vendor's SDK.
// Only the configured remote connector requires WalletConnect's peer package.
export const getWagmiConfig = () => {
  const adapter = new WagmiAdapter({
    networks: [...walletNetworks],
    projectId: walletProjectId,
    connectors: [injected()],
    transports: {
      [studionet.id]: http(),
      [studioDevnet.id]: http(),
      [localnet.id]: http(),
      [bradbury.id]: http()
    },
    storage: createStorage({ storage: cookieStorage }),
    ssr: true
  })
  adapters.set(adapter.wagmiConfig, adapter)
  return adapter.wagmiConfig
}
