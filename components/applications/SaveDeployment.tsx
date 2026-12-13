'use client'

import { track } from '@/lib/analytics'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useAuth } from '@/components/providers/SiweAuthProvider'
import SignInButton from '@/components/auth/SignInButton'
import { Button } from '@/components/ui/Foundation'

export function SaveDeployment({ deploymentId }: { deploymentId: string }) {
  const { authenticated, sessionAddress } = useAuth()
  const [pending, setPending] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [signIn, setSignIn] = useState(false)
  useEffect(() => {
    setSaved(false)
    setError(null)
    setSignIn(false)
  }, [sessionAddress, deploymentId])
  return (
    <div className="sy-stack">
      {saved ? (
        <Link href="/saved" className="sy-text-link">
          View saved application ↗
        </Link>
      ) : (
        <Button
          variant="secondary"
          disabled={pending}
          onClick={async () => {
            if (!authenticated) {
              setSignIn(true)
              return
            }
            setPending(true)
            setError(null)
            try {
              const response = await fetch('/api/saved', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'save', deploymentId })
              })
              const data = await response.json()
              if (!response.ok) throw new Error(data.error || 'This deployment could not be saved.')
              setSaved(true)
              track('application_saved')
            } catch (cause) {
              setError(
                cause instanceof Error ? cause.message : 'Saving is temporarily unavailable.'
              )
            } finally {
              setPending(false)
            }
          }}
        >
          {pending ? 'Saving…' : 'Save application'}
        </Button>
      )}
      {signIn && !authenticated && (
        <>
          <p className="sy-caption">Sign in to keep this exact deployment across devices.</p>
          <SignInButton />
        </>
      )}
      {error && (
        <p className="sy-caption" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
