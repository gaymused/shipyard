import type { NetworkId } from '@/types'

function boundedSource(value: string | null): string | null {
  return value && value.length <= 131_072 && new TextEncoder().encode(value).byteLength <= 131_072
    ? value
    : null
}

/** Import an address-only cache only when history identifies one environment. */
export function readCachedSource(
  network: NetworkId,
  address: string,
  storage?: Pick<Storage, 'getItem' | 'setItem'>
): string | null {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined)
  if (!target) return null
  try {
    const key = `shipyard:source:${network}:${address.toLowerCase()}`
    const current = boundedSource(target.getItem(key))
    if (current) return current
    const historyText = target.getItem('gendeploy:deployments') ?? '[]'
    if (historyText.length > 1_048_576) return null
    const history: unknown = JSON.parse(historyText)
    if (!Array.isArray(history)) return null
    const environments = new Set(
      history
        .filter(
          (row) =>
            row &&
            typeof row.address === 'string' &&
            row.address.toLowerCase() === address.toLowerCase()
        )
        .map((row) => row.network)
    )
    if (environments.size !== 1 || !environments.has(network)) return null
    const legacy = boundedSource(
      target.getItem(`gendeploy:source:${address}`) ??
        target.getItem(`gendeploy:source:${address.toLowerCase()}`)
    )
    if (legacy) target.setItem(key, legacy)
    return legacy
  } catch {
    return null
  }
}
