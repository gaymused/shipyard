'use client'

import { useEffect, useRef } from 'react'
import { LANDING } from './content'
import ReferenceDocument from './ReferenceDocument'

export default function ReferenceLanding() {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let cancelled = false
    let dispose: (() => void) | undefined
    void import('./field-engine')
      .then(({ mountField }) => {
        if (!cancelled && root.current) dispose = mountField(root.current, LANDING)
      })
      .catch(() => root.current?.classList.add('ready', 'boot-fallback'))
    return () => {
      cancelled = true
      dispose?.()
    }
  }, [])
  return (
    <div className="landing-reference" ref={root}>
      <ReferenceDocument />
    </div>
  )
}
