'use client'

import { getAllNetworks } from '@/lib/genlayer/networks'
import { useDeployStore } from '@/hooks/useDeployStore'
import { useNetworkHealth } from '@/hooks/useNetworkHealth'
import { track } from '@/lib/analytics'

export default function NetworkSelector() {
  const { selectedNetwork, setSelectedNetwork } = useDeployStore()
  const health = useNetworkHealth()
  return (
    <fieldset className="sy-network-fieldset">
      <legend>02 / Environment</legend>
      <div className="sy-stack">
        {getAllNetworks().filter(network => network.status !== 'retired').map(network => (
          <label key={network.id} className="sy-environment-option">
            <span className="sy-inline-actions">
              <input type="radio" name="deployment-environment" value={network.id} checked={selectedNetwork === network.id} disabled={!network.writeEnabled} onChange={() => { setSelectedNetwork(network.id); track('network_selected', { network: network.id }) }} />
              <span>{network.name}</span>
              <span className="sy-caption">{!network.writeEnabled ? 'Configuration required' : health[network.id] === 'idle' ? 'Select to check your local instance' : health[network.id] === 'loading' ? 'Checking compatibility' : health[network.id] === 'down' ? 'Unavailable or incompatible' : health[network.id] === 'slow' ? 'Verified, responding slowly' : 'Verified'}</span>
            </span>
            <span className="sy-caption">{network.writeEnabled ? network.description : network.unavailableReason}</span>
          </label>
        ))}
      </div>
      <p className="sy-caption">Shared chain IDs do not identify consensus deployments. Identity and fees are checked again before signing.</p>
    </fieldset>
  )
}
