'use client'

import { useId } from 'react'
import { useTheme, type Appearance } from '@/components/providers/ThemeProvider'

export default function AppearanceControl() {
  const id = useId()
  const { appearance, ready, setAppearance } = useTheme()
  return (
    <label htmlFor={id} className="sy-appearance">
      <span className="sr-only">Appearance</span>
      <select
        id={id}
        value={appearance}
        disabled={!ready}
        onChange={(event) => setAppearance(event.target.value as Appearance)}
        aria-label="Appearance"
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  )
}
