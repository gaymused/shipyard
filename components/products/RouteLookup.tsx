'use client'
import { useState } from 'react'
import { Button } from '@/components/ui/Foundation'

const networks = [['4221', 'GenLayer testnet'], ['61999', 'Studionet'], ['11155111', 'Ethereum Sepolia'], ['84532', 'Base Sepolia'], ['421614', 'Arbitrum Sepolia'], ['97', 'BNB Testnet']] as const

export default function RouteLookup({ routes }: { routes: Array<{ id: string; source: number; destination: number }> }) {
  const [source, setSource] = useState('4221')
  const [destination, setDestination] = useState('84532')
  const [result, setResult] = useState('')

  function lookup() {
    if (source === destination) {
      setResult('Choose different source and destination networks to look up a route.')
      return
    }
    const found = routes.filter(route => route.source === Number(source) && route.destination === Number(destination))
    setResult(found.length
      ? `${found.length} registry entries: ${found.map(route => route.id).join(', ')}. Each still requires current evidence and policy checks.`
      : 'No qualified route for this pair. Quotes, transaction construction and execution are unavailable.')
  }

  return <form className="sy-panel sy-stack" aria-labelledby="route-lookup-heading" onSubmit={event => { event.preventDefault(); lookup() }}>
    <h2 id="route-lookup-heading">Look up qualified routes</h2>
    <p>Check Shipyard&apos;s route inventory locally. Provider quotes and liquidity are unavailable here.</p>
    <div className="sy-field">
      <label htmlFor="route-source">Source environment</label>
      <select id="route-source" value={source} onChange={event => { setSource(event.target.value); setResult('') }}>
        {networks.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
    </div>
    <div className="sy-field">
      <label htmlFor="route-destination">Destination environment</label>
      <select id="route-destination" value={destination} onChange={event => { setDestination(event.target.value); setResult('') }}>
        {networks.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
    </div>
    <Button type="submit">Check route inventory</Button>
    <p role="status">{result}</p>
  </form>
}
