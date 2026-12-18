'use client'

import { useState } from 'react'
import Image from 'next/image'
import { ArrowDownUp, ArrowRight, ChevronDown, Route } from 'lucide-react'
import { atomicAmount } from '@/lib/products/amount'
import { QUALIFIED_EXECUTION_ROUTES } from '@/lib/guardian/policy'
import { NETWORK_MARKS } from '@/lib/products/network-marks'
import './labs.css'

const networks = [
  { id: '4221', label: 'GenLayer testnet', blockchainId: 'genlayer-testnet' },
  { id: '84532', label: 'Base Sepolia', blockchainId: 'base-sepolia' },
  { id: '11155111', label: 'Ethereum Sepolia', blockchainId: 'ethereum-sepolia' },
]

function NetworkPicker({ id, label, value, onChange }: {
  id: string
  label: string
  value: string
  onChange: (id: string) => void
}) {
  const network = networks.find(item => item.id === value)
  const mark = network && NETWORK_MARKS[network.blockchainId]
  return <div className="px-bridge-picker">
    <label htmlFor={id}>{label}</label>
    <div className="px-bridge-network">
      <span className="px-bridge-icon" aria-hidden="true">
        {mark && <Image src={mark} alt="" width={24} height={24} unoptimized />}
      </span>
      <select id={id} value={value} onChange={event => onChange(event.target.value)}>
        {networks.map(network => <option key={network.id} value={network.id}>{network.label}</option>)}
      </select>
      <ChevronDown size={15} strokeWidth={1.5} aria-hidden="true" />
    </div>
  </div>
}

export default function BridgeExperience() {
  const [source, setSource] = useState('4221')
  const [destination, setDestination] = useState('84532')
  const [amount, setAmount] = useState('1')
  const [review, setReview] = useState('')

  function inspect() {
    try {
      if (source === destination) {
        setReview('Choose different source and destination networks to inspect a bridge transfer.')
        return
      }
      const units = atomicAmount(amount, '18')
      const routes = QUALIFIED_EXECUTION_ROUTES.filter(route =>
        route.source.chainId === Number(source) && route.destination.chainId === Number(destination))
      setReview(units + ' base units. ' + routes.length + ' qualified routes for this pair.')
    } catch (error) {
      setReview(error instanceof Error ? error.message : 'Invalid amount.')
    }
  }

  return <div className="px-bridge-workbench">
    <div className="px-bridge-workbench-head">
      <span><Route size={17} strokeWidth={1.5} aria-hidden="true" /> Transfer workbench</span>
      <small>Offline preview</small>
    </div>
    <form className="px-bridge-workbench-body" onSubmit={event => { event.preventDefault(); inspect() }}>
      <div className="px-bridge-leg">
        <NetworkPicker id="bridge-source" label="From" value={source} onChange={value => { setSource(value); setReview('') }} />
        <div className="px-bridge-amount">
          <label htmlFor="bridge-amount">Amount in test GEN</label>
          <div><input id="bridge-amount" inputMode="decimal" maxLength={116} value={amount} onChange={event => { setAmount(event.target.value); setReview('') }} /><span>GEN</span></div>
        </div>
      </div>
      <div className="px-bridge-swap"><button type="button" aria-label="Swap source and destination" onClick={() => { setSource(destination); setDestination(source); setReview('') }}><ArrowDownUp size={17} strokeWidth={1.5} aria-hidden="true" /></button></div>
      <div className="px-bridge-leg">
        <NetworkPicker id="bridge-destination" label="To" value={destination} onChange={value => { setDestination(value); setReview('') }} />
        <div className="px-bridge-estimate"><span>Destination amount</span><strong>Unavailable</strong></div>
      </div>
      <dl className="px-bridge-review"><dt>Provider</dt><dd>Unavailable</dd><dt>Fee estimate</dt><dd>No quote</dd><dt>Token mapping</dt><dd>Unqualified</dd></dl>
      <button className="px-button" type="submit">Inspect transfer <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" /></button>
      <button className="px-disabled-transfer" type="button" disabled>Transfer unavailable</button>
      <p className="px-note">Interface demonstration. No wallet, quote request or transaction.</p>
      <p role="status" className="px-review-result">{review}</p>
    </form>
  </div>
}

const settlementStages = [
  ['Review', 'Bind the route, recipient, asset and exact amount. The current qualified inventory is empty.'],
  ['Source inclusion', 'A source receipt establishes inclusion. Protocol-specific source finality is a separate requirement.'],
  ['Destination verification', 'Independent destination evidence must match the original message, recipient and asset before completion.'],
  ['Recovery', 'Retain the original hash and provider identity. Preserve unknown outcomes and never create an automatic replacement transfer.'],
]

export function BridgeLifecycle() {
  const [step, setStep] = useState(0)
  return <div className="px-lifecycle-demo">
    <p className="px-overline">Settlement model / offline walkthrough</p>
    <div className="px-stage-tabs" role="group" aria-label="Settlement demonstration stages">
      {settlementStages.map(([name], index) => <button key={name} aria-pressed={step === index} onClick={() => setStep(index)}><span>0{index + 1}</span>{name}</button>)}
    </div>
    <p>{settlementStages[step][1]}</p>
  </div>
}
