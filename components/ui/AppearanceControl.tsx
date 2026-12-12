'use client'

import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme } from '@/components/providers/ThemeProvider'

const choices = [
  { value: 'light', label: 'Light appearance', Icon: Sun },
  { value: 'dark', label: 'Dark appearance', Icon: Moon },
  { value: 'system', label: 'Use system appearance', Icon: Monitor },
] as const

export default function AppearanceControl() {
  const { appearance, ready, setAppearance } = useTheme()
  return (
    <div className="sy-appearance" role="group" aria-label="Appearance">
      {choices.map(({ value, label, Icon }) => (
        <button key={value} type="button" aria-label={label} title={label}
          aria-pressed={appearance === value} disabled={!ready}
          onClick={() => setAppearance(value)}>
          <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}
