'use client'

import { useEffect } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { useDeployStore } from '@/hooks/useDeployStore'
import ContractPanel from '@/components/interact/ContractPanel'
import { getAllNetworks, NETWORKS, isNetworkId } from '@/lib/genlayer/networks'
import type { NetworkId } from '@/types'
import AppPage from '@/components/layout/AppPage'
import { Badge, Notice } from '@/components/ui/Foundation'

// Back link: goes to /history if arrived from there, otherwise /deploy
function BackLink() {
  const searchParams = useSearchParams()
  const from = searchParams.get('from')

  return (
    <Link
      href={
        from === 'history'
          ? '/history'
          : from === 'deploy'
            ? '/deploy'
            : from === 'saved'
              ? '/saved'
              : from === 'workspaces'
                ? '/workspaces'
                : '/registry'
      }
      className="sy-text-link"
    >
      {from === 'history'
        ? '← History'
        : from === 'deploy'
          ? '← Deployment'
          : from === 'saved'
            ? '← Saved'
            : from === 'workspaces'
              ? '← Workspaces'
              : '← Discover'}
    </Link>
  )
}

export default function InteractPage() {
  const params = useParams()
  const searchParams = useSearchParams()
  const address = typeof params.address === 'string' ? params.address : ''
  const { selectedNetwork, setSelectedNetwork } = useDeployStore()

  const networkParam = searchParams.get('network')
  const expectedEnvironmentId = searchParams.get('environmentId') ?? undefined
  const workspaceId = searchParams.get('workspaceId')
  const releaseId = searchParams.get('releaseId')
  const releaseLinkInvalid =
    Boolean(workspaceId || releaseId) &&
    (!workspaceId ||
      !releaseId ||
      !expectedEnvironmentId ||
      ![workspaceId, releaseId].every((id) =>
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
      ))
  const networkId: NetworkId =
    networkParam && isNetworkId(networkParam) ? (networkParam as NetworkId) : selectedNetwork

  useEffect(() => {
    if (networkParam && isNetworkId(networkParam)) {
      setSelectedNetwork(networkParam as NetworkId)
    }
  }, [networkParam, setSelectedNetwork])

  return (
    <AppPage
      eyebrow="CONTRACT / INTERACT"
      title={
        <>
          Use this <em>contract.</em>
        </>
      }
      description="Inspect the current schema, read public methods, and review fees before submitting a write."
      actions={<Badge>{NETWORKS[networkId].name}</Badge>}
    >
      <BackLink />
      {networkParam === null && !expectedEnvironmentId && !workspaceId && !releaseId && (
        <label className="sy-field">
          Contract environment
          <select value={networkId} onChange={(event) => {
            const id = event.target.value
            if (isNetworkId(id)) setSelectedNetwork(id)
          }}>
            {getAllNetworks().filter((network) => network.status !== 'retired' || network.id === networkId)
              .map((network) => <option key={network.id} value={network.id}>{network.name}</option>)}
          </select>
        </label>
      )}

      {releaseLinkInvalid ? (
        <Notice title="Incomplete release link" error>
          Open the release from its workspace to preserve its application configuration and
          deployment identity.
        </Notice>
      ) : networkParam && !isNetworkId(networkParam) ? (
        <Notice title="Unknown environment" error>
          Choose a supported environment from Discover. No contract request has been made for this
          link.
        </Notice>
      ) : expectedEnvironmentId &&
        !new RegExp(`^${networkId}:0x[0-9a-f]{64}$`).test(expectedEnvironmentId) ? (
        <Notice title="Invalid recorded environment" error>
          Open the original saved deployment or release link. No contract request has been made for
          this link.
        </Notice>
      ) : (
        <ContractPanel
          address={address}
          networkId={networkId}
          expectedEnvironmentId={expectedEnvironmentId}
          releaseContext={workspaceId && releaseId ? { workspaceId, releaseId } : undefined}
        />
      )}
    </AppPage>
  )
}
