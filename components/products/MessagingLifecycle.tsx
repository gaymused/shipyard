'use client'
import { useState } from 'react'

const stages = [
  { title: 'Construct', detail: 'Bind the source deployment, destination deployment, nonce and expiry to the payload. This example stays in your browser.' },
  { title: 'Authenticate', detail: 'A qualified transport must verify protocol-specific proof and the exact sending endpoint. A digest alone is insufficient.' },
  { title: 'Finalize', detail: 'Source inclusion and protocol finality must be established before destination admission.' },
  { title: 'Admit once', detail: 'Durable atomic replay protection must reserve the authenticated message identity. Duplicate delivery must not execute again.' },
]
export default function MessagingLifecycle() {
 const [stage,setStage] = useState(0)
 return <section className="mx-lifecycle" aria-label="Offline message lifecycle demonstration">
  <div className="mx-window-heading"><span>MESSAGE EXPLORER</span><span className="mx-demo-label">Offline demonstration</span></div>
  <div className="mx-endpoints"><div><span className="mx-node-icon">S</span><strong>Source deployment</strong><small>Outbox identity</small></div><div className="mx-packet-line"><span>{'{ message }'}</span></div><div><span className="mx-node-icon mx-node-destination">D</span><strong>Destination deployment</strong><small>Inbox identity</small></div></div>
  <div className="mx-stage-tabs" role="tablist" aria-label="Message lifecycle stages">{stages.map((item,index)=><button key={item.title} role="tab" id={`message-stage-${index}`} aria-controls="message-stage-panel" aria-selected={stage===index} tabIndex={stage===index?0:-1} onKeyDown={event=>{if(event.key==='ArrowRight'||event.key==='ArrowLeft'){event.preventDefault();const next=(stage+(event.key==='ArrowRight'?1:3))%4;setStage(next);document.getElementById(`message-stage-${next}`)?.focus()}}} onClick={()=>setStage(index)}><span>0{index+1}</span>{item.title}</button>)}</div>
  <div id="message-stage-panel" role="tabpanel" aria-labelledby={`message-stage-${stage}`} className="mx-stage-detail"><h3>{stages[stage].title}</h3><p>{stages[stage].detail}</p></div>
  <div className="mx-footnote"><span className="mx-status-dot"/> No relay connected. No message sent.</div>
 </section>
}
