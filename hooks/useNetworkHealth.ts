'use client'

import { useEffect, useState } from 'react'
import type { NetworkId } from '@/types'
import { getAllNetworks } from '@/lib/genlayer/networks'
import { verifyNetwork } from '@/lib/genlayer/capabilities'

export type HealthStatus = 'loading' | 'up' | 'slow' | 'down'
const initial = () => Object.fromEntries(getAllNetworks().map(network => [network.id, network.writeEnabled ? 'loading' : 'down'])) as Record<NetworkId, HealthStatus>
export function useNetworkHealth(): Record<NetworkId, HealthStatus> {
  const [health, setHealth] = useState(initial)
  useEffect(() => {
    const controller = new AbortController()
    let running = false
    async function refresh() {
      if (running) return
      running = true
      try {
      await Promise.all(getAllNetworks().filter(network => network.writeEnabled).map(async network => {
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
  }, [])
  return health
}
