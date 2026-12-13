'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { track } from '@/lib/analytics'

export function AnalyticsPageView() {
  const pathname = usePathname()
  const lastPath = useRef<string | null>(null)
  useEffect(() => {
    if (!pathname || pathname.startsWith('/admin') || pathname === lastPath.current) return
    const referrer = lastPath.current ? 'internal' : document.referrer || 'direct'
    lastPath.current = pathname
    track('page_viewed', { path: pathname, referrer })
  }, [pathname])
  return null
}
