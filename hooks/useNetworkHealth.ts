'use client'

import { useEffect, useState } from 'react'
import type { NetworkId } from '@/types'
import { getAllNetworks, getContractReadNetworks } from '@/lib/genlayer/networks'
import { verifyNetwork } from '@/lib/genlayer/capabilities'
import { useDeployStore } from './useDeployStore'

export type HealthStatus = 'idle' | 'loading' | 'up' | 'slow' | 'down' | 'unqualified'
const initial = () => {
  const eligible = new Set(getContractReadNetworks().map(network => network.id))
  return Object.fromEntries(getAllNetworks().map(network => [network.id, !eligible.has(network.id) ? 'unqualified' : network.id === 'localnet' ? 'idle' : 'loading'])) as Record<NetworkId, HealthStatus>
}
export function useNetworkHealth(): Record<NetworkId, HealthStatus> {
  const selectedNetwork = useDeployStore(state => state.selectedNetwork)
  const [health, setHealth] = useState(initial)
  useEffect(() => {
    const controller = new AbortController()
    setHealth(previous => ({ ...previous, localnet: selectedNetwork === 'localnet' ? 'loading' : 'idle' }))
    let running = false
    async function refresh() {
      if (running) return
      running = true
      try {
      // Local services are contacted only after the user selects Localnet.
      await Promise.all(getContractReadNetworks().filter(network => network.id !== 'localnet' || selectedNetwork === 'localnet').map(async network => {
        const started = Date.now()
        let status: HealthStatus
        try { await verifyNetwork(network.id, controller.signal); status = Date.now() - started > 2000 ? 'slow' : 'up' }
        catch { status = 'down' }
        if (!controller.signal.aborted) setHealth(previous => ({ ...previous, [network.id]: status }))
      }))
      } finally { running = false }
    }
    void refresh()
    const timer = setInterval(() => void refresh(), 60_000)
    return () => { clearInterval(timer); controller.abort() }
  }, [selectedNetwork])
  return health
}
