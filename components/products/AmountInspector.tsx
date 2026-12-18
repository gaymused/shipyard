'use client'
import { useState } from 'react'
import { atomicAmount } from '@/lib/products/amount'
import { Button, Field } from '@/components/ui/Foundation'
export default function AmountInspector() {
  const [amount, setAmount] = useState(''), [decimals, setDecimals] = useState('18'), [output, setOutput] = useState('')
  function inspect() { try { setOutput(atomicAmount(amount, decimals) + ' base units') } catch (error) { setOutput(error instanceof Error ? error.message : 'Invalid amount.') } }
  return <section className="sy-panel sy-stack"><h2>Check an amount offline</h2><p>Convert an amount to exact base units. Precision is your input, not a verified token configuration. This does not request a quote, check funds or authorize a transfer.</p><Field label="Token amount" value={amount} onChange={event => { setAmount(event.target.value); setOutput('') }} maxLength={116} inputMode="decimal" /><Field label="Asset decimals" value={decimals} onChange={event => { setDecimals(event.target.value); setOutput('') }} maxLength={2} inputMode="numeric" /><Button onClick={inspect}>Convert to base units</Button><p className="sy-break" role="status">{output}</p></section>
}
