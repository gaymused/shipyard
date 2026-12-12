import 'server-only'
import { sha256 } from 'viem'
import type { NetworkId } from '@/types'
import { createReadClient, checkedAddress } from '@/lib/genlayer/client'
import { readEnvironmentIdentity } from '@/lib/genlayer/environment'
import { checkedRuntimeSchema } from '@/lib/genlayer/validation'

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value !== null && typeof value === 'object')
    return (
      '{' +
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => JSON.stringify(key) + ':' + canonical(item))
        .join(',') +
      '}'
    )
  return JSON.stringify(value) ?? 'null'
}
type Target = {
  network: NetworkId
  environmentId: string
  address: string
  sourceHash: string | null
  schema: unknown
}
type Dependencies = { identity: typeof readEnvironmentIdentity; reader: typeof createReadClient }
/** A manual point-in-time read, not uptime monitoring or execution certification. */
export async function inspectDeploymentHealth(
  target: Target,
  overrides: Partial<Dependencies> = {}
) {
  const dependencies = {
      identity: readEnvironmentIdentity,
      reader: createReadClient,
      ...overrides
    },
    started = Date.now()
  const unknown = { source: 'unavailable', schema: 'unavailable' }
  try {
    const current = await dependencies.identity(target.network)
    if (current !== target.environmentId)
      return {
        status: 'environment-drift',
        environment: 'changed',
        ...unknown,
        checkedAt: new Date().toISOString(),
        elapsedMs: Date.now() - started
      }
    const client = await dependencies.reader(target.network),
      address = checkedAddress(target.address)
    const [code, schema] = await Promise.allSettled([
      client.getContractCodeBytes(address),
      client.getContractSchema(address)
    ])
    // Never bind observations made across an environment reset to the old release.
    if ((await dependencies.identity(target.network)) !== target.environmentId)
      return {
        status: 'environment-drift',
        environment: 'changed',
        ...unknown,
        checkedAt: new Date().toISOString(),
        elapsedMs: Date.now() - started
      }
    const source =
      code.status === 'fulfilled' && target.sourceHash
        ? sha256(code.value).toLowerCase() === target.sourceHash.toLowerCase()
          ? 'matched'
          : 'changed'
        : 'unavailable'
    let compatibility = 'unavailable'
    if (schema.status === 'fulfilled') {
      try {
        compatibility =
          canonical(checkedRuntimeSchema(schema.value)) ===
          canonical(checkedRuntimeSchema(target.schema))
            ? 'matched'
            : 'changed'
      } catch {
        /* Unsupported schema evidence stays unavailable. */
      }
    }
    return {
      status:
        source === 'changed' || compatibility === 'changed'
          ? 'deployment-drift'
          : source === 'matched' && compatibility === 'matched'
            ? 'matched'
            : 'partial',
      environment: 'matched',
      source,
      schema: compatibility,
      checkedAt: new Date().toISOString(),
      elapsedMs: Date.now() - started
    }
  } catch {
    return {
      status: 'unavailable',
      environment: 'unavailable',
      ...unknown,
      checkedAt: new Date().toISOString(),
      elapsedMs: Date.now() - started
    }
  }
}
