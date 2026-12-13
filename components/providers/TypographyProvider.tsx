'use client'

import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { defaultTypography, parseTypography, TYPOGRAPHY_KEY, type Typography, type FontChoice } from '@/lib/typography'

const TypographyContext = createContext({
  preference: defaultTypography(), ready: false,
  selectFont: (_font: FontChoice) => {}, setSize: (_size: number) => {}, reset: () => {},
})
export function TypographyProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreference] = useState<Typography>(defaultTypography)
  const [ready, setReady] = useState(false)
  const apply = useCallback((next: Typography) => {
    document.documentElement.dataset.font = next.font
    document.documentElement.style.setProperty('--sy-text-scale', String(next.sizes[next.font] / 100))
    window.dispatchEvent(new Event('shipyard:typography-changed'))
  }, [])
  useEffect(() => {
    const read = () => {
      let raw = null
      try { raw = localStorage.getItem(TYPOGRAPHY_KEY) } catch { /* Storage is optional. */ }
      const next = parseTypography(raw)
      setPreference(next)
      apply(next)
      setReady(true)
    }
    const sync = (event: StorageEvent) => { if (event.key === TYPOGRAPHY_KEY || event.key === null) read() }
    read()
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [apply])
  const save = (next: Typography) => {
    const valid = parseTypography(JSON.stringify(next))
    setPreference(valid)
    apply(valid)
    try { localStorage.setItem(TYPOGRAPHY_KEY, JSON.stringify(valid)) } catch { /* Changes still apply in this tab. */ }
  }
  return <TypographyContext.Provider value={{ preference, ready,
    selectFont: font => save({ ...preference, font }),
    setSize: size => save({ ...preference, sizes: { ...preference.sizes, [preference.font]: size } }),
    reset: () => save(defaultTypography()),
  }}>{children}</TypographyContext.Provider>
}
export const useTypography = () => useContext(TypographyContext)
