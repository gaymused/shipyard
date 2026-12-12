'use client'

import { useDeployStore } from '@/hooks/useDeployStore'
import { useWallet } from '@/hooks/useWallet'
import { NETWORKS } from '@/lib/genlayer/networks'
import { track } from '@/lib/analytics'
import { Button } from '@/components/ui/Foundation'

export default function FaucetWidget() {
  const { selectedNetwork } = useDeployStore()
  const wallet = useWallet()
  const network = NETWORKS[selectedNetwork]
  if (!wallet.isConnected || !network.faucetUrl || !network.writeEnabled) return null
  return <aside className="sy-panel sy-stack" aria-label="Test funds">
    <p>Balance: {wallet.balance === null ? 'Unavailable' : `${wallet.balance} GEN`}. Use the environment faucet if you need test funds.</p>
    <div className="sy-inline-actions">
      <a className="sy-text-link" href={network.faucetUrl} target="_blank" rel="noopener noreferrer" onClick={() => track('faucet_opened', { network: selectedNetwork })}>Open faucet ↗</a>
      <Button variant="quiet" onClick={() => wallet.refreshBalance()}>Refresh balance</Button>
    </div>
    <p className="sy-caption">Complete the request on the faucet site. A link click does not confirm a request or token delivery.</p>
  </aside>
}
