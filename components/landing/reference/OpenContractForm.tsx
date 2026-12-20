'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { isAddress } from 'viem'
import { getContractReadNetworks, DEFAULT_NETWORK } from '@/lib/genlayer/networks'
import { createReadClient } from '@/lib/genlayer/client'
import type { NetworkId } from '@/types'

export default function OpenContractForm() {
  const router = useRouter()
  const [address, setAddress] = useState('')
  const [network, setNetwork] = useState<NetworkId>(DEFAULT_NETWORK)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const generation = useRef(0)
  const pending = useRef(false)
  useEffect(
    () => () => {
      generation.current++
    },
    []
  )
  async function open(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (pending.current) return
    if (!isAddress(address.trim())) {
      setError('Enter a valid contract address beginning with 0x.')
      return
    }
    const request = ++generation.current
    const target = address.trim() as `0x${string}`
    const environment = network
    pending.current = true
    setBusy(true)
    try {
      await (await createReadClient(environment)).getContractSchema(target)
      if (request === generation.current) router.push(`/interact/${target}?network=${environment}`)
    } catch {
      if (request === generation.current)
        setError(
          'The contract schema could not be loaded on this environment. Check the address and network, then retry.'
        )
    } finally {
      if (request === generation.current) {
        pending.current = false
        setBusy(false)
      }
    }
  }
  return (
    <form onSubmit={open} noValidate>
      <span className="card-label">▚ OPEN A CONTRACT</span>
      <label className="field-label" htmlFor="landing-contract">
        CONTRACT ADDRESS
      </label>
      <input
        type="text"
        id="landing-contract"
        disabled={busy}
        value={address}
        onChange={(event) => setAddress(event.target.value)}
        placeholder="0x…"
        spellCheck={false}
        autoComplete="off"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? 'landing-contract-error' : undefined}
        required
      />
      <label className="field-label" htmlFor="landing-environment">
        ENVIRONMENT
      </label>
      <select
        id="landing-environment"
        disabled={busy}
        value={network}
        onChange={(event) => setNetwork(event.target.value as NetworkId)}
      >
        {getContractReadNetworks().map((item) => (
          <option value={item.id} key={item.id}>
            {item.name}
          </option>
        ))}
      </select>
      {error && (
        <p id="landing-contract-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="open-contract-submit" disabled={busy}>
        {busy ? 'CHECKING CONTRACT…' : 'OPEN CONTRACT →'}
      </button>
      <p className="form-note">PUBLIC READS FIRST. WALLET REVIEW BEFORE WRITES.</p>
      <Link className="cta-mail" href="/registry">
        BROWSE RECORDED CONTRACTS ↗
      </Link>
    </form>
  )
}
