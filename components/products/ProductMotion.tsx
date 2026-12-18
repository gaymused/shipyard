'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowDownUp, Check, FileCheck2, Fingerprint, LockKeyhole, RotateCcw, ShieldCheck } from 'lucide-react'
import './product-motion.css'

const diagrams = {
  policy: {
    label: 'Guardian policy flow',
    caption: 'A proposal needs verified identity and policy evidence before it can proceed.',
    steps: [
      { Icon: FileCheck2, label: 'Proposal', detail: 'Intent and quote' },
      { Icon: Fingerprint, label: 'Verify identity', detail: 'Chain and runtime' },
      { Icon: LockKeyhole, label: 'Policy gate', detail: 'Rules and expiry' },
    ],
  },
  settlement: {
    label: 'Bridge settlement flow',
    caption: 'Source inclusion and destination verification require separate evidence.',
    steps: [
      { Icon: ArrowDownUp, label: 'Route review', detail: 'Asset and recipient' },
      { Icon: FileCheck2, label: 'Source receipt', detail: 'Inclusion and finality' },
      { Icon: Check, label: 'Destination', detail: 'Independent proof' },
    ],
  },
} as const

export default function ProductMotion({ diagram }: { diagram: keyof typeof diagrams }) {
  const figure = useRef<HTMLElement>(null)
  const [play, setPlay] = useState(0)
  const [reduced, setReduced] = useState(false)
  const content = diagrams[diagram]

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReduced(media.matches)
    sync()
    media.addEventListener('change', sync)
    const element = figure.current
    if (!element || !('IntersectionObserver' in window)) {
      return () => media.removeEventListener('change', sync)
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      if (!media.matches) setPlay(current => current || 1)
      observer.disconnect()
    }, { threshold: 0.35 })

    observer.observe(element)
    return () => {
      observer.disconnect()
      media.removeEventListener('change', sync)
    }
  }, [])

  return (
    <figure className="px-motion" data-diagram={diagram} ref={figure}>
      <div className="px-motion-header">
        <span><ShieldCheck size={17} strokeWidth={1.6} aria-hidden="true" />{content.label}</span>
        <button type="button" className="px-motion-replay" aria-label={'Replay ' + content.label} disabled={reduced} onClick={() => setPlay(current => current + 1)}>
          <RotateCcw size={17} strokeWidth={1.6} aria-hidden="true" />
        </button>
      </div>
      <div className="px-motion-map" key={play} data-playing={play > 0 && !reduced}>
        {content.steps.map(({ Icon, label, detail }) => (
          <div className="px-motion-node" key={label}>
            <span className="px-motion-icon"><Icon size={23} strokeWidth={1.55} aria-hidden="true" /></span>
            <strong>{label}</strong>
            <span>{detail}</span>
          </div>
        ))}
        <div className="px-motion-trace" aria-hidden="true">
          <svg viewBox="0 0 600 52" preserveAspectRatio="none" focusable="false">
            <path d="M100 0V29H500V0M300 0V29" />
            <path className="px-motion-trace-active" d="M100 0V29H500V0" pathLength="100" />
            <circle cx="100" cy="29" r="4" />
            <circle cx="300" cy="29" r="4" />
            <circle cx="500" cy="29" r="4" />
          </svg>
          <span className="px-motion-packet" />
        </div>
      </div>
      <figcaption>{content.caption} <span>Illustration</span></figcaption>
    </figure>
  )
}
