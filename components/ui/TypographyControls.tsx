'use client'

import { useId } from 'react'
import { Minus, Plus, RotateCcw } from 'lucide-react'
import { useTypography } from '@/components/providers/TypographyProvider'
import { FONT_OPTIONS, MIN_TEXT_SIZE, MAX_TEXT_SIZE, TEXT_SIZE_STEP, type FontChoice } from '@/lib/typography'

export default function TypographyControls({ compact = false }: { compact?: boolean }) {
  const { preference, ready, selectFont, setSize, reset } = useTypography()
  const id = useId()
  const size = preference.sizes[preference.font]
  if (compact) return (
    <fieldset className="sy-typography sy-typography-compact" disabled={!ready}>
      <legend className="sr-only">Site typography</legend>
      <label className="con-item">
        <span className="con-label">FONT</span>
        <select aria-label="Font" value={preference.font} onChange={event => selectFont(event.target.value as FontChoice)}>
          {FONT_OPTIONS.map(font => <option key={font.id} value={font.id}>{font.id === 'inter' ? 'Inter' : font.label}</option>)}
        </select>
      </label>
      <label className="con-item">
        <span className="con-label">TEXT SIZE <b className="con-val">{size}%</b></span>
        <input type="range" aria-label="Text size" aria-valuetext={`${size}%`} min={MIN_TEXT_SIZE} max={MAX_TEXT_SIZE} step={TEXT_SIZE_STEP} value={size} onChange={event => setSize(Number(event.target.value))} style={{ '--fill': `${(size - MIN_TEXT_SIZE) / (MAX_TEXT_SIZE - MIN_TEXT_SIZE) * 100}%` } as React.CSSProperties} />
      </label>
    </fieldset>
  )
  return (
    <fieldset className="sy-typography" disabled={!ready}>
      <legend>Site typography</legend>
      <div className="sy-typography-controls">
        <label htmlFor={id}>Font</label>
        <select id={id} value={preference.font} onChange={event => selectFont(event.target.value as FontChoice)}>
          {FONT_OPTIONS.map(font => <option key={font.id} value={font.id}>{font.label}</option>)}
        </select>
        <div className="sy-text-size" role="group" aria-label="Text size">
          <button type="button" aria-label="Decrease text size" disabled={size <= MIN_TEXT_SIZE} onClick={() => setSize(size - TEXT_SIZE_STEP)}><Minus size={16} aria-hidden="true" /></button>
          <output aria-live="polite" aria-label="Current text size">{size}%</output>
          <button type="button" aria-label="Increase text size" disabled={size >= MAX_TEXT_SIZE} onClick={() => setSize(size + TEXT_SIZE_STEP)}><Plus size={16} aria-hidden="true" /></button>
        </div>
        <button type="button" className="sy-type-reset" onClick={reset}><RotateCcw size={15} aria-hidden="true" />Reset type</button>
        <span className="sy-type-note">Landing page and app. Hero unchanged.</span>
      </div>
    </fieldset>
  )
}
