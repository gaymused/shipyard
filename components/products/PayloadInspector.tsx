'use client'
import { useState } from 'react'
import { keccak256 } from 'viem'
import { Button } from '@/components/ui/Foundation'
export default function PayloadInspector() {
  const [text, setText] = useState(''), [result, setResult] = useState('')
  function inspect() { const bytes = new TextEncoder().encode(text); setResult(bytes.length > 65536 ? 'Payload exceeds the local 65,536-byte inspection bound.' : `${bytes.length} UTF-8 bytes. Keccak-256: ${keccak256(bytes)}`) }
  return <section className="sy-panel sy-stack"><h2>Inspect a payload locally</h2><p>This browser-only check measures UTF-8 bytes and computes a Keccak-256 digest. It neither encodes a transport message nor authenticates a sender or proof. Do not paste secrets.</p><div className="sy-field"><label htmlFor="message-payload">Text payload</label><textarea id="message-payload" rows={5} maxLength={65536} value={text} onChange={event => { setText(event.target.value); setResult('') }} /></div><Button onClick={inspect}>Inspect bytes and digest</Button><p role="status" className="sy-break">{result}</p></section>
}
