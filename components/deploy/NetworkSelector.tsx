'use client'

import Link from 'next/link'
import { contractReadBlocker, getAllNetworks } from '@/lib/genlayer/networks'
import { useDeployStore } from '@/hooks/useDeployStore'
import { useNetworkHealth, type HealthStatus } from '@/hooks/useNetworkHealth'
import { track } from '@/lib/analytics'
import { finalizedProbeAddress } from '@/lib/genlayer/finalized-read-probes'

const healthLabels: Record<HealthStatus, string> = {
  idle: 'Select to check your local instance', loading: 'Checking runtime compatibility',
  down: 'Runtime check failed', slow: 'Verified, responding slowly', up: 'Runtime verified',
  unqualified: 'Contract runtime approval pending',
}

export default function NetworkSelector() {
  const { selectedNetwork, setSelectedNetwork } = useDeployStore()
  const health = useNetworkHealth()
  const probeAddress = finalizedProbeAddress(selectedNetwork)
  return (
    <fieldset className="sy-network-fieldset">
      <legend>02 / Environment</legend>
      <div className="sy-stack">
        {getAllNetworks().filter(network => network.status !== 'retired').map(network => (
          <label key={network.id} className="sy-environment-option">
            <span className="sy-inline-actions">
              <input type="radio" name="deployment-environment" value={network.id} checked={selectedNetwork === network.id} onChange={() => { setSelectedNetwork(network.id); track('network_selected', { network: network.id }) }} />
              <span>{network.name}</span>
              <span className="sy-caption">{healthLabels[health[network.id]]}</span>
            </span>
            <span className="sy-caption">{contractReadBlocker(network) ?? network.description}</span>
            {!network.writeEnabled && <span className="sy-caption">{network.unavailableReason}</span>}
          </label>
        ))}
      </div>
      {probeAddress && <p className="sy-caption"><Link href={`/interact/${probeAddress}?network=${selectedNetwork}`}>Read the finalized Shipyard test contract</Link></p>}
      <p className="sy-caption">Shared chain IDs do not identify consensus deployments. Identity and fees are checked again before signing. <Link href="/networks">View chain balances and explorers</Link>.</p>
    </fieldset>
  )
}
