import { FAUCET_PROVIDERS } from '@/lib/faucets/providers'

/** Existing definitions projected for discovery, never an execution grant. */
export function getProductCatalog() {
  return {
    schemaVersion: 1,
    faucets: FAUCET_PROVIDERS.map(({
      id, blockchainId, name, network, asset, mode, enabled, url, source,
      verifiedAt, eligibility, claimAmount, cooldown,
    }) => ({
      id, blockchainId, name, network, asset, mode, enabled, url, source,
      verifiedAt, eligibility, claimAmount, cooldown,
    })),
    // No qualified provider adapters are configured. Do not synthesize routes.
    routes: [],
    capabilities: { faucetDirectory: 'implemented', managedClaims: 'unavailable',
      bridgeExecution: 'unavailable', crossChainExecution: 'unavailable',
      interoperabilityExecution: 'unavailable', guardianExecution: 'unavailable' },
    executionEnabled: false,
  } as const
}
