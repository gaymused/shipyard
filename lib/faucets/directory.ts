import type { FaucetProvider } from './providers'

export function filterFaucets(
  providers: readonly FaucetProvider[],
  filters: { network: string; asset: string; search: string },
) {
  const search = filters.search.trim().toLowerCase()
  return providers.filter(provider =>
    provider.enabled &&
    (filters.network === 'all' || provider.blockchainId === filters.network) &&
    (filters.asset === 'all' || provider.asset === filters.asset) &&
    `${provider.name} ${provider.network} ${provider.asset}`.toLowerCase().includes(search),
  )
}

/** Present identical provider offers once, retaining each network's own record. */
export function groupFaucets(providers: readonly FaucetProvider[]) {
  const groups = new Map<string, FaucetProvider[]>()
  for (const provider of providers) {
    const key = JSON.stringify([
      provider.name, provider.url, provider.source, provider.asset,
      provider.claimAmount, provider.cooldown, provider.mode,
    ])
    const group = groups.get(key)
    if (group) group.push(provider)
    else groups.set(key, [provider])
  }
  return [...groups.values()]
}
