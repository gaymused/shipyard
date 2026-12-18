'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { useConfig, useConnection, useDisconnect } from 'wagmi'
import { asWalletProvider } from '@/lib/genlayer/provider'

/** The standard AppKit picker owns wallet discovery, QR pairing, and mobile links. */
export function ConnectButton({ chainStatus: _chainStatus }: { chainStatus?: 'none' }) {
  const config = useConfig()
  const connection = useConnection()
  const disconnect = useDisconnect()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  useEffect(() => {
    if (!open) { dialog.current?.close(); return }
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.current?.showModal()
    return () => { document.body.style.overflow = overflow }
  }, [open])
  const address = connection.address
  const label = !mounted
    ? 'Connect wallet'
    : pending
      ? 'Opening wallets…'
      : connection.status === 'reconnecting'
        ? 'Restoring wallet…'
        : connection.status === 'connecting'
          ? 'Connecting wallet…'
          : connection.isConnected && address
            ? `${address.slice(0, 6)}…${address.slice(-4)}`
            : 'Connect wallet'
  async function chooseWallet() {
    setError(null)
    setPending(true)
    try {
      const { walletModal } = await import('@/lib/wallet-modal')
      const modal = await walletModal(config)
      setOpen(false)
      await modal.open({ view: connection.isConnected ? 'Account' : 'Connect' })
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Wallet connection could not open. Retry shortly.'
      )
      setOpen(true)
    } finally {
      setPending(false)
    }
  }
  return (
    <>
      <button
        type="button"
        className="wallet-connect"
        disabled={!mounted || pending}
        data-wallet-status={mounted ? connection.status : 'initializing'}
        aria-busy={
          mounted &&
          (pending || connection.status === 'connecting' || connection.status === 'reconnecting')
        }
        onClick={() => {
          if (connection.isConnected) {
            setError(null)
            setOpen(true)
          } else void chooseWallet()
        }}
      >
        {label}
      </button>
      <dialog
        ref={dialog}
        className="transaction-review sy-wallet-dialog"
        aria-labelledby={title}
        onCancel={() => setOpen(false)}
        onClose={() => setOpen(false)}
      >
        <h2 id={title}>
          {mounted && connection.isConnected ? 'Connected wallet' : 'Wallet connection'}
        </h2>
        {mounted && connection.isConnected && (
          <>
            <p className="sy-wallet-address">{address}</p>
            <p className="sy-wallet-provider">{connection.connector?.name}</p>
            <button type="button" disabled={pending} onClick={() => void chooseWallet()}>
              Manage wallet
            </button>
            {connection.connector?.type === 'injected' && (
              <button
                type="button"
                disabled={pending || disconnect.isPending}
                onClick={async () => {
                  setError(null)
                  setPending(true)
                  try {
                    const provider = asWalletProvider(await connection.connector!.getProvider())
                    await provider.request({
                      method: 'wallet_requestPermissions',
                      params: [{ eth_accounts: {} }]
                    })
                    setOpen(false)
                  } catch (cause) {
                    setError(
                      cause instanceof Error
                        ? cause.message
                        : 'Wallet permissions could not be renewed. Disconnect in your wallet and connect again.'
                    )
                  } finally {
                    setPending(false)
                  }
                }}
              >
                Renew wallet permissions
              </button>
            )}
            <button
              type="button"
              disabled={disconnect.isPending || pending}
              onClick={() =>
                disconnect.mutate(
                  {},
                  { onSuccess: () => setOpen(false), onError: (cause) => setError(cause.message) }
                )
              }
            >
              Disconnect
            </button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {(!mounted || !connection.isConnected) && (
          <button type="button" disabled={pending} onClick={() => void chooseWallet()}>
            Retry wallet connection
          </button>
        )}
        <button type="button" onClick={() => setOpen(false)}>
          Close
        </button>
      </dialog>
    </>
  )
}
