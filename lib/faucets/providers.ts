export type FaucetProvider = {
  id: string
  blockchainId: string
  name: string
  network: string
  asset: string
  mode: 'external'
  enabled: boolean
  url: string
  source: string
  verifiedAt: string
  eligibility: string
  claimAmount: string | null
  cooldown: string | null
}
const external = { mode: 'external', enabled: true, verifiedAt: '2026-12-17' } as const
export const FAUCET_PROVIDERS: readonly FaucetProvider[] = [
  { ...external, id: 'genlayer-foundation', blockchainId: 'genlayer-testnet', name: 'GenLayer Foundation faucet', network: 'GenLayer testnet', asset: 'GEN', url: 'https://testnet-faucet.genlayer.foundation', source: 'https://docs.genlayer.com/developers/networks', verifiedAt: '2026-12-18', eligibility: 'The faucet lists GitHub sign-in, an account older than three months with a public repository, and a 0.1 ETH balance on Ethereum, an eligible L2, or Sepolia. Clarke and Bradbury share this balance.', claimAmount: '100 GEN documented', cooldown: 'Once per week according to the live faucet' },
  { ...external, id: 'studionet-studio', blockchainId: 'studionet', name: 'GenLayer Studio integrated faucet', network: 'Studionet', asset: 'GEN', url: 'https://studio.genlayer.com', source: 'https://docs.genlayer.com/developers/intelligent-contracts/tools/genlayer-studio', eligibility: 'Open the stable Studio and use its accounts and faucet controls. Studionet state and balances are separate from chain 4221.', claimAmount: null, cooldown: null },
  { ...external, id: 'cdp-base-sepolia', verifiedAt: '2026-12-18', blockchainId: 'base-sepolia', name: 'Coinbase Developer Platform faucet', network: 'Base Sepolia', asset: 'Test ETH', url: 'https://portal.cdp.coinbase.com/onchain-tools/faucet', source: 'https://docs.cdp.coinbase.com/faucets/introduction/welcome', eligibility: 'CDP account sign-in required. Choose Base Sepolia in the provider portal.', claimAmount: '0.0001 ETH documented', cooldown: 'Up to 1,000 ETH claims per 24 hours documented; provider enforces eligibility' },
  { ...external, id: 'cdp-ethereum-sepolia', verifiedAt: '2026-12-18', blockchainId: 'ethereum-sepolia', name: 'Coinbase Developer Platform faucet', network: 'Ethereum Sepolia', asset: 'Test ETH', url: 'https://portal.cdp.coinbase.com/onchain-tools/faucet', source: 'https://docs.cdp.coinbase.com/faucets/introduction/welcome', eligibility: 'CDP account sign-in required. Choose Ethereum Sepolia in the provider portal.', claimAmount: '0.0001 ETH documented', cooldown: 'Up to 1,000 ETH claims per 24 hours documented; provider enforces eligibility' },
  { ...external, id: 'arbitrum-faucet-dev', blockchainId: 'arbitrum-sepolia', name: 'Arbitrum faucet aggregator', network: 'Arbitrum Sepolia', asset: 'Test ETH', url: 'https://arbitrum.faucet.dev/', source: 'https://docs.arbitrum.io/chain-info#faucet-list', eligibility: 'Third-party provider listed in official Arbitrum documentation. Select Arb Sepolia, not Ethereum Sepolia. Confirm eligibility on the provider.', claimAmount: null, cooldown: null },
  { ...external, id: 'solana-foundation', blockchainId: 'solana-devnet', name: 'Solana Foundation faucet', network: 'Solana Devnet', asset: 'Test SOL', url: 'https://faucet.solana.com', source: 'https://solana.com/developers/cookbook/development/airdrops-and-faucets', eligibility: 'Choose Devnet. GitHub sign-in can increase limits; account validation may reject some accounts. The provider prohibits AI agents from using this web faucet.', claimAmount: null, cooldown: null },
  { ...external, id: 'bnb-chain', blockchainId: 'bnb-testnet', name: 'BNB Chain faucet', network: 'BNB Testnet', asset: 'tBNB', url: 'https://www.bnbchain.org/en/testnet-faucet', source: 'https://docs.bnbchain.org/bnb-smart-chain/developers/faucet/', eligibility: 'Enter a BNB testnet address and follow provider checks. Official support channels are available when online claims are unavailable.', claimAmount: null, cooldown: 'Provider FAQ documents one request per 24 hours across tokens' },
  { ...external, id: 'xlayer-official', blockchainId: 'xlayer-testnet', name: 'X Layer official faucet', network: 'X Layer Testnet', asset: 'Test OKB', url: 'https://web3.okx.com/xlayer/faucet', source: 'https://web3.okx.com/onchainos/dev-docs/xlayer/developer/bridge/get-testnet-okb-from-faucet', eligibility: 'Choose the X Layer testnet OKB option and enter your EVM address. Provider eligibility applies.', claimAmount: '0.2 OKB documented', cooldown: 'One claim per day documented' }
]
