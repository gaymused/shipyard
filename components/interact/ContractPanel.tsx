'use client'
import ContractExperience from './ContractExperience'
import type { NetworkId } from '@/types'
export default function ContractPanel({
  address,
  networkId,
  expectedEnvironmentId,
  releaseContext
}: {
  address: string
  networkId: NetworkId
  expectedEnvironmentId?: string
  releaseContext?: { workspaceId: string; releaseId: string }
}) {
  return (
    <ContractExperience
      key={`${networkId}:${address.toLowerCase()}:${expectedEnvironmentId ?? 'current'}:${releaseContext?.workspaceId ?? ''}:${releaseContext?.releaseId ?? ''}`}
      address={address}
      networkId={networkId}
      expectedEnvironmentId={expectedEnvironmentId}
      releaseContext={releaseContext}
    />
  )
}
