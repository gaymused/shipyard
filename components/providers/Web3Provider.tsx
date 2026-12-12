'use client'

import { useEffect, useState } from 'react'
import { WagmiProvider, cookieToInitialState } from 'wagmi'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { getWagmiConfig } from '@/lib/wagmi'

export function Web3Provider({
  children,
  cookie
}: {
  children: React.ReactNode
  cookie?: string | null
}) {
  const [queryClient] = useState(() => new QueryClient())
  const [wagmiConfig] = useState(getWagmiConfig)
  const [initialState] = useState(() => cookieToInitialState(wagmiConfig, cookie))
  useEffect(() => {
    let restore = !!initialState?.connections.size
    try {
      restore ||= localStorage.getItem('shipyard:wallet-modal-initialized') === '1'
    } catch {
      /* No saved connection hint. */
    }
    if (restore)
      void import('@/lib/wallet-modal')
        .then(({ walletModal }) => walletModal(wagmiConfig))
        .catch(() => {
          // Explicit connection surfaces an actionable failure; rendering stays usable.
        })
  }, [initialState, wagmiConfig])

  return (
    <WagmiProvider config={wagmiConfig} initialState={initialState} reconnectOnMount>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  )
}
