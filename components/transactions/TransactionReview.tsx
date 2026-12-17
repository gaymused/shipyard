'use client'

import { useEffect, useRef, useState } from 'react'
import { formatEther } from 'viem'
import { NETWORKS } from '@/lib/genlayer/networks'
import { parseFeeProfile, type FeePosture, type FeeProfileEntry } from '@/lib/genlayer/fees'
import type { FeeQuote, ReviewDecision } from '@/lib/genlayer/transactions'

export default function TransactionReview({
  quote,
  onDecision
}: {
  quote: FeeQuote
  onDecision: (decision: ReviewDecision) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [posture, setPosture] = useState<FeePosture>(quote.posture)
  const [profile, setProfile] = useState<FeeProfileEntry | undefined>(quote.profile)
  const [revised, setRevised] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  async function loadProfile(file: File | undefined) {
    if (!file) return
    try {
      if (file.size > 65_536) throw new Error('Fee profiles must be smaller than 64 KiB.')
      const parsed = parseFeeProfile(await file.text())
      if (parsed.network && parsed.network !== quote.networkId)
        throw new Error('This profile declares a different network.')
      if (parsed.chainId && parsed.chainId !== NETWORKS[quote.networkId].chainId)
        throw new Error('This profile declares a different chain.')
      if (parsed.sourceHash && parsed.sourceHash !== quote.sourceHash)
        throw new Error('This profile does not match the current contract source.')
      const selected = quote.kind === 'deploy' ? parsed.deploy : parsed.methods[quote.method ?? '']
      if (!selected) throw new Error('The profile has no entry for this action.')
      setProfile(selected)
      setRevised(true)
      setError(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The fee profile could not be read.')
    }
  }
  return (
    <dialog
      ref={dialog}
      className="transaction-review"
      aria-labelledby="transaction-review-title"
      onCancel={(event) => {
        event.preventDefault()
        onDecision({ action: 'cancel' })
      }}
    >
      <h2 id="transaction-review-title">Review transaction</h2>
      <p>
        {NETWORKS[quote.networkId].name}:{' '}
        {quote.kind === 'deploy' ? 'Deploy contract' : quote.method}
      </p>
      {quote.account && <p className="break-all">Signing account: {quote.account}</p>}
      {quote.target && <p className="break-all">Contract: {quote.target}</p>}
      {quote.sourceHash && (
        <details>
          <summary>Reviewed source identity</summary>
          <p className="break-all">{quote.sourceHash}</p>
        </details>
      )}
      {quote.decisionId && <p>Decision being appealed: {quote.decisionId}</p>}
      <dl className="transaction-facts">
        <div>
          <dt>{quote.recovery === 'appeal' ? 'Current appeal charge' : 'Protocol fee deposit'}</dt>
          <dd>{formatEther(BigInt(quote.deposit))} GEN</dd>
        </div>
        <div>
          <dt>GEN sent to the contract</dt>
          <dd>{formatEther(BigInt(quote.value))} GEN</dd>
        </div>
        <div>
          <dt>Quote source</dt>
          <dd>
            {quote.recovery === 'appeal'
              ? 'Live protocol appeal charge'
              : quote.source === 'profile'
                ? 'Imported allocation estimate, not currently qualified'
                : 'Network defaults with execution headroom, not measured for this contract'}
          </dd>
        </div>
      </dl>
      <p>
        {quote.recovery === 'appeal'
          ? 'This charge applies to the current decision. An appeal does not guarantee a different outcome. Wallet gas is separate.'
          : quote.gasless
            ? 'This deployment currently reports protocol fees disabled.'
            : 'The deposit is a maximum protocol budget. Final consumption and refunds are settled later. Wallet gas is separate.'}
      </p>
      {Object.keys(quote.distribution).length > 0 && (
        <details>
          <summary>Allocations and price caps</summary>
          <dl className="transaction-facts">
            {Object.entries(quote.distribution).map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{Array.isArray(value) ? value.join(', ') : value}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      {!quote.recovery && (
        <>
          <label htmlFor="fee-posture">Funded appeal posture</label>
          <select
            id="fee-posture"
            value={posture}
            onChange={(event) => {
              setPosture(event.target.value as FeePosture)
              setRevised(true)
            }}
          >
            <option value="low">Low: 1 appeal round</option>
            <option value="standard">Standard: 3 appeal rounds</option>
            <option value="high">High: 5 appeal rounds</option>
          </select>
          <label htmlFor="fee-profile">Import fee-profile.json allocations</label>
          <input
            id="fee-profile"
            type="file"
            accept="application/json,.json"
            onChange={(event) => void loadProfile(event.target.files?.[0])}
          />
          <p>
            Profiles can be measured on a compatible local runtime and quoted at live network
            prices. They must cover this source and its expensive and message-producing branches. An
            imported file is not a security certification.
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="transaction-actions">
        <button type="button" onClick={() => onDecision({ action: 'cancel' })}>
          Cancel
        </button>
        <button
          type="button"
          disabled={Boolean(error)}
          onClick={() =>
            onDecision(revised ? { action: 'revise', posture, profile } : { action: 'approve' })
          }
        >
          {revised ? 'Update quote' : 'Continue to wallet'}
        </button>
      </div>
      <p>
        The live policy and quote expiry are checked again before submission. A changed quote
        requires another review.
      </p>
    </dialog>
  )
}
