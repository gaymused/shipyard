import 'server-only'
import { inspectWrite } from './write-evidence'
import { recoveryCapabilities } from '@/lib/genlayer/recovery'
import { readEnvironmentIdentity } from '@/lib/genlayer/environment'
import { NETWORKS } from '@/lib/genlayer/networks'
import type { NetworkId } from '@/types'

type Target = {
  network: NetworkId
  environmentId: string
  hash: string
  sender: string
  address: string
}
type Dependencies = {
  inspect: typeof inspectWrite
  capabilities: typeof recoveryCapabilities
  identity: typeof readEnvironmentIdentity
}

/** Fresh guidance is deliberately separate from immutable receipt evidence. */
export async function inspectRecoveryGuidance(
  target: Target,
  overrides: Partial<Dependencies> = {}
) {
  const dependencies = {
    inspect: inspectWrite,
    capabilities: recoveryCapabilities,
    identity: readEnvironmentIdentity,
    ...overrides
  }
  const unknown = (reason: string) => ({
    status: 'unavailable',
    actions: [] as string[],
    checkedAt: new Date().toISOString(),
    reason
  })
  try {
    if ((await dependencies.identity(target.network)) !== target.environmentId)
      return unknown(
        'The environment identity changed. Recovery is unavailable for this recorded deployment.'
      )
    const current = await dependencies.inspect(target.network, target.hash)
    if (
      current.status !== 'observed' ||
      current.environment.identity !== target.environmentId ||
      current.evidence.tx_id.toLowerCase() !== target.hash.toLowerCase() ||
      current.evidence.sender.toLowerCase() !== target.sender.toLowerCase() ||
      current.evidence.address.toLowerCase() !== target.address.toLowerCase()
    )
      return unknown(
        'Current protocol evidence could not be bound to this recorded transaction, sender and target.'
      )
    const available = await dependencies.capabilities({
      hash: target.hash as `0x${string}`,
      networkId: target.network,
      deploymentId: NETWORKS[target.network].deploymentId,
      deploymentFingerprint: current.environment.consensus_fingerprint,
      account: target.sender,
      phase: current.evidence.phase
    })
    if ((await dependencies.identity(target.network)) !== target.environmentId)
      return unknown('The environment changed during inspection. No recovery action is enabled.')
    const terminal = ['finalized', 'failed', 'cancelled'].includes(current.evidence.phase)
    return {
      status: terminal ? 'terminal' : 'checked',
      actions: terminal
        ? []
        : [
            ...(available.cancel ? ['cancel'] : []),
            ...(available.appealCharge !== undefined ? ['appeal'] : []),
            ...(available.topUp ? ['top-up'] : [])
          ],
      checkedAt: new Date().toISOString(),
      phase: current.evidence.phase,
      appealCharge: available.appealCharge?.toString() ?? null,
      topUpDeposit: available.topUp?.feeValue.toString() ?? null,
      decisionId: available.decisionId ?? null,
      reason: terminal
        ? 'The current protocol state is terminal. No cancellation, appeal or fee top-up is available.'
        : 'Only currently supported actions are listed. Missing actions are unavailable or could not be established.',
      scope:
        'Read-only point-in-time guidance. No signature, transaction or recovery request was submitted. Recheck eligibility and fees in the wallet review before acting.'
    }
  } catch {
    return unknown(
      'Current protocol recovery evidence is unavailable. The stored receipt is unchanged.'
    )
  }
}
