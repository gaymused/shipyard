'use client'

import { createContext, useCallback, useContext, useEffect, useState } from 'react'

export type Appearance = 'system' | 'light' | 'dark'
const ThemeContext = createContext<{
  appearance: Appearance
  ready: boolean
  setAppearance: (value: Appearance) => void
}>({ appearance: 'system', ready: false, setAppearance: () => {} })
export const THEME_BOOTSTRAP = `(function(){try{var p=localStorage.getItem('shipyard:appearance')||'system';if(!['light','dark','system'].includes(p))p='system';var d=p==='dark'||(p==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';document.documentElement.classList.toggle('dark',d);document.documentElement.style.colorScheme=d?'dark':'light'}catch(e){}})()`

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [appearance, updateAppearance] = useState<Appearance>('system')
  const [ready, setReady] = useState(false)
  const apply = useCallback((value: Appearance) => {
    const dark =
      value === 'dark' || (value === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.documentElement.classList.toggle('dark', dark)
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
    window.dispatchEvent(new Event('shipyard:appearance-changed'))
  }, [])
  const setAppearance = useCallback(
    (value: Appearance) => {
      updateAppearance(value)
      try {
        localStorage.setItem('shipyard:appearance', value)
      } catch {
        /* Appearance still works when persistence is unavailable. */
      }
      apply(value)
    },
    [apply]
  )
  useEffect(() => {
    const read = () => {
      let value: string | null = null
      try {
        value = localStorage.getItem('shipyard:appearance')
      } catch {
        /* Use the system preference. */
      }
      const selected: Appearance = value === 'light' || value === 'dark' ? value : 'system'
      updateAppearance(selected)
      apply(selected)
      setReady(true)
    }
    const media = matchMedia('(prefers-color-scheme: dark)')
    read()
    media.addEventListener('change', read)
    window.addEventListener('storage', read)
    return () => {
      media.removeEventListener('change', read)
      window.removeEventListener('storage', read)
    }
  }, [apply])
  return (
    <ThemeContext.Provider value={{ appearance, ready, setAppearance }}>
      {children}
    </ThemeContext.Provider>
  )
}

export const useTheme = () => useContext(ThemeContext)
