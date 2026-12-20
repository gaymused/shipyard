'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useConnection, useSignMessage } from 'wagmi'
import { Web3Provider } from '@/components/providers/Web3Provider'
import { ConnectButton } from '@/components/wallet/ConnectButton'
import { useSiweAuth } from '@/hooks/useSiweAuth'
import { checkedOwnershipMessage } from '@/lib/faucets/ownership-client'

type Widget = { render: (element: HTMLElement, options: Record<string, unknown>) => string; remove: (id: string) => void; reset: (id: string) => void }
declare global { interface Window { turnstile?: Widget } }
async function post(body: unknown) {
  const response = await fetch('/api/faucet/ownership', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw Error('Ownership verification is unavailable or rejected. No payout was requested.')
  return response.json()
}
function Ownership() {
  const connection = useConnection(), auth = useSiweAuth(), { signMessageAsync } = useSignMessage()
  const container = useRef<HTMLDivElement>(null), widget = useRef<string | null>(null), version = useRef(0)
  const authLock = useRef(false), mounted = useRef(true)
  const [token, setToken] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false)
  const [authBusy, setAuthBusy] = useState(false), [widgetFailed, setWidgetFailed] = useState(false), [widgetAttempt, setWidgetAttempt] = useState(0)
  const siteKey = process.env.NEXT_PUBLIC_FAUCET_TURNSTILE_SITE_KEY
  const invalidate = useCallback(() => { version.current++ }, [])
  useEffect(() => { version.current++; setBusy(false); setMessage(''); setToken(''); if (widget.current) window.turnstile?.reset(widget.current) }, [connection.address, connection.chainId, auth.sessionAddress, auth.status, auth.authenticated])
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; invalidate() } }, [invalidate])
  useEffect(() => {
    if (!siteKey) return
    let disposed = false
    setWidgetFailed(false)
    const failed = () => { if (!disposed) { setToken(''); setWidgetFailed(true); setMessage('The challenge could not load. Retry the challenge or try again later.') } }
    const render = () => {
      if (disposed || !container.current || !window.turnstile || widget.current) return
      try {
        widget.current = window.turnstile.render(container.current, { sitekey: siteKey, action: 'faucet-claim', callback: (value: string) => { if (!disposed) { setToken(value); setWidgetFailed(false) } }, 'expired-callback': () => { if (!disposed) setToken('') }, 'error-callback': failed })
      } catch { failed() }
    }
    let script = document.querySelector<HTMLScriptElement>('script[data-shipyard-faucet-turnstile]')
    if (script?.dataset.loadFailed === 'true') { script.remove(); script = null }
    if (!script) { script = document.createElement('script'); script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; script.async = true; script.dataset.shipyardFaucetTurnstile = 'true'; document.head.appendChild(script) }
    const scriptError = () => { if (script) script.dataset.loadFailed = 'true'; failed() }
    script.addEventListener('load', render); script.addEventListener('error', scriptError); render()
    return () => { disposed = true; script?.removeEventListener('load', render); script?.removeEventListener('error', scriptError); if (widget.current) window.turnstile?.remove(widget.current); widget.current = null }
  }, [siteKey, widgetAttempt])
  async function authenticate() {
    if (authLock.current || busy || !connection.isConnected) return
    authLock.current = true; setAuthBusy(true)
    try { await auth.signIn() }
    catch { if (mounted.current) setMessage('Wallet authentication could not be confirmed. Retry later.') }
    finally { authLock.current = false; if (mounted.current) setAuthBusy(false) }
  }
  async function verify() {
    const address = connection.address, current = version.current
    if (!address || !auth.authenticated || !token || busy || authLock.current) return
    setBusy(true); setMessage('Checking GitHub and wallet authentication…')
    try {
      const response = await fetch('/api/faucet/auth/session', { cache: 'no-store', signal: AbortSignal.timeout(10000) })
      const session = await response.json()
      if (!response.ok || session.authenticated !== true) throw Error('Sign in with GitHub before verifying ownership.')
      const requestId = crypto.randomUUID()
      const challenge = checkedOwnershipMessage(await post({ action: 'challenge', requestId }), address, requestId, window.location.origin)
      if (current !== version.current) throw Error('Wallet changed. Start a fresh verification.')
      const signature = await signMessageAsync({ message: challenge.message })
      if (current !== version.current) throw Error('Wallet changed. Start a fresh verification.')
      const result = await post({ action: 'verify', challenge: challenge.challenge, signature, captchaToken: token })
      if (current !== version.current) return
      if (result.ownershipVerified !== true || result.payoutEnabled !== false) throw Error('Ownership response could not be verified.')
      setMessage('Wallet ownership verified for this request. Public payouts remain disabled; no transaction was submitted.')
    } catch (error) { if (current === version.current) setMessage(error instanceof Error ? error.message : 'Ownership verification failed.') }
    finally { if (current === version.current) { setBusy(false); setToken(''); if (widget.current) window.turnstile?.reset(widget.current) } }
  }
  return <div className="sy-faucet-ownership"><h3>Verify your receiving wallet</h3><p>This signs ownership messages only. It does not request or authorize a payout.</p><ConnectButton />
    <button className="px-button" type="button" disabled={!connection.isConnected || busy || authBusy} onClick={() => void authenticate()}>{authBusy ? 'Authenticating…' : 'Authenticate wallet'}</button>
    <div ref={container} />{!siteKey && <p>Turnstile is not configured in this environment. Ownership verification is unavailable.</p>}
    {widgetFailed && <button className="px-button" type="button" disabled={busy || authBusy} onClick={() => setWidgetAttempt(value => value + 1)}>Retry challenge</button>}
    <button className="px-button" type="button" disabled={!siteKey || !auth.authenticated || !token || busy || authBusy || widgetFailed} onClick={() => void verify()}>{busy ? 'Verifying…' : 'Sign ownership challenge'}</button>
    <p role="status">{message || auth.error}</p></div>
}
export default function FaucetOwnership() { return <Web3Provider><Ownership /></Web3Provider> }
