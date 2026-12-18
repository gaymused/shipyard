import { Fingerprint, FileCode2, Network, ArrowRight, Timer, Layers } from 'lucide-react'

export default function MessagingArchitecture() {
  return <div className="mx-message-scene" role="img" aria-label="Message architecture illustration. Source and destination deployments, exact payload identity and expiry are bound to authenticated protocol proof.">
    <div className="mx-wire-sheet mx-wire-back" />
    <div className="mx-wire-sheet mx-wire-front">
      <div className="mx-wire-title"><Network size={18} strokeWidth={1.5} /><span>Message envelope</span><span>v1</span></div>
      <div className="mx-wire-icon-row">
        <span><FileCode2 size={20} strokeWidth={1.5} /></span>
        <span><Fingerprint size={20} strokeWidth={1.5} /></span>
        <span><Timer size={20} strokeWidth={1.5} /></span>
        <span><Layers size={20} strokeWidth={1.5} /></span>
      </div>
      <div className="mx-wire-field"><span>Source</span><strong>Chain / deployment / sender</strong></div>
      <div className="mx-wire-field"><span>Destination</span><strong>Chain / deployment / receiver</strong></div>
      <div className="mx-wire-field mx-wire-payload"><span>Payload hash</span><strong>Bounded bytes / exact identity</strong></div>
      <div className="mx-wire-field"><span>Nonce and expiry</span><strong>One admission / time bound</strong></div>
      <div className="mx-wire-bottom"><Fingerprint size={16} strokeWidth={1.5} /><span>Protocol proof required</span><ArrowRight size={16} strokeWidth={1.5} /></div>
    </div>
  </div>
}
