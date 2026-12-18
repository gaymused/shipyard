import { keccak256, toHex } from 'viem'
import type { NetworkId } from '@/types'
import { readEnvironmentIdentity } from './environment'
import { validateRuntimeSource, type RuntimeValidation } from './validation'

export interface ComparisonEvidence {
  sourceHash: string
  network: NetworkId
  result: RuntimeValidation
  environmentBefore: string | null
  environmentAfter: string | null
  checkedAt: number
}
const VALIDITY_MS = 120000
export async function checkComparisonSource(source: string, network: NetworkId, dependencies = {
  identity: readEnvironmentIdentity, validate: validateRuntimeSource, now: Date.now
}): Promise<ComparisonEvidence> {
  const checkedAt = dependencies.now()
  const identity = async () => {
    try { return await dependencies.identity(network) } catch { return null }
  }
  const environmentBefore = await identity()
  const result = await dependencies.validate(source, network)
  const environmentAfter = await identity()
  return { sourceHash: keccak256(toHex(source)), network, result, environmentBefore,
    environmentAfter, checkedAt }
}

export function comparisonCanPrepare(evidence: ComparisonEvidence | null, source: string, network: NetworkId, now = Date.now()): boolean {
  if (!evidence || evidence.network !== network || evidence.result.network !== network ||
      evidence.result.status !== 'schema-checked' || !evidence.result.schema ||
      evidence.sourceHash !== keccak256(toHex(source)) || evidence.result.sourceHash !== evidence.sourceHash ||
      !Number.isSafeInteger(now) || !Number.isSafeInteger(evidence.checkedAt) ||
      evidence.checkedAt > now || now - evidence.checkedAt >= VALIDITY_MS) return false
  return typeof evidence.environmentBefore === 'string' &&
    new RegExp(`^${network}:0x[0-9a-f]{64}$`).test(evidence.environmentBefore) &&
    evidence.environmentBefore === evidence.environmentAfter
}

/** Call immediately before preparing; deployment's own signing guard repeats it. */
export async function assertComparisonCurrent(evidence: ComparisonEvidence, source: string, network: NetworkId,
  identity = readEnvironmentIdentity, now = Date.now): Promise<void> {
  if (!comparisonCanPrepare(evidence, source, network, now()) ||
      await identity(network) !== evidence.environmentAfter ||
      !comparisonCanPrepare(evidence, source, network, now()))
    throw new Error('Comparison evidence expired or the environment changed. Check this runtime again.')
}
