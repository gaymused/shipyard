'use client'

import { usePathname } from 'next/navigation'
import { useEffect } from 'react'
import { track } from '@/lib/analytics'

// Fires a first-party page_viewed event on each client navigation.
export function AnalyticsPageView() {
  const pathname = usePathname()

  useEffect(() => {
    if (!pathname) return
    track('page_viewed', { path: `${pathname}${window.location.search}` })
  }, [pathname])

  return null
}
