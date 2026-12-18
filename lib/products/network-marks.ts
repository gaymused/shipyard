/** Local presentation assets. These paths do not qualify a network or route. */
const genLayerMark = '/brand/genlayer/GenLayer_Mark_White.svg'

export const NETWORK_MARKS: Readonly<Record<string, string>> = {
  'genlayer-testnet': genLayerMark,
  'genlayer-mainnet': genLayerMark,
  studionet: genLayerMark,
  'base-sepolia': '/brand/networks/base.svg',
  'ethereum-sepolia': '/brand/networks/ethereum.svg',
  'arbitrum-sepolia': '/brand/networks/arbitrum.svg',
  'solana-devnet': '/brand/networks/solana.svg',
  'bnb-testnet': '/brand/networks/bnb-chain.svg',
  'xlayer-testnet': '/brand/networks/x-layer.svg',
}
