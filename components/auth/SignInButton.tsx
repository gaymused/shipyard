'use client'

import { useConnection } from 'wagmi'
import { ConnectButton } from '@/components/wallet/ConnectButton'
import { useAuth } from '@/components/providers/SiweAuthProvider'
import { Badge, Button } from '@/components/ui/Foundation'

// Wallet sign-in affordance. Not yet placed in any page: drop it in wherever the
// first write/ownership feature needs an authenticated session.
export default function SignInButton() {
  const { isConnected } = useConnection()
  const { authenticated, sessionAddress, signIn, signOut, status, error } = useAuth()

  if (!isConnected) return <ConnectButton chainStatus="none" />

  if (status === 'loading') {
    return (
      <span className="sy-caption" role="status">
        Checking sign-in…
      </span>
    )
  }

  if (authenticated) {
    const short = sessionAddress ? `${sessionAddress.slice(0, 6)}…${sessionAddress.slice(-4)}` : ''
    return (
      <div className="sy-inline-actions">
        <Badge state="success">Signed in {short}</Badge>
        <Button variant="secondary" onClick={signOut}>
          Sign out
        </Button>
      </div>
    )
  }

  return (
    <div className="sy-stack">
      <Button onClick={signIn}>Sign in with wallet</Button>
      {error && (
        <span role="alert" className="sy-caption">
          {error}
        </span>
      )}
    </div>
  )
}
