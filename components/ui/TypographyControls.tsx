'use client'

import { useId } from 'react'
import { Minus, Plus, RotateCcw } from 'lucide-react'
import { useTypography } from '@/components/providers/TypographyProvider'
import { FONT_OPTIONS, MIN_TEXT_SIZE, MAX_TEXT_SIZE, TEXT_SIZE_STEP, type FontChoice } from '@/lib/typography'

export default function TypographyControls({ compact = false }: { compact?: boolean }) {
  const { preference, ready, selectFont, setSize, reset } = useTypography()
  const id = useId()
  const size = preference.sizes[preference.font]
  return (
    <fieldset className="sy-typography" disabled={!ready}>
      <legend>{compact ? 'Type' : 'Site typography'}</legend>
      <div className="sy-typography-controls">
        <label htmlFor={id} className={compact ? 'sr-only' : undefined}>Font</label>
        <select id={id} value={preference.font} onChange={event => selectFont(event.target.value as FontChoice)}>
          {FONT_OPTIONS.map(font => <option key={font.id} value={font.id}>{compact && font.id === 'inter' ? 'Inter' : font.label}</option>)}
        </select>
        <div className="sy-text-size" role="group" aria-label="Text size">
          <button type="button" aria-label="Decrease text size" disabled={size <= MIN_TEXT_SIZE} onClick={() => setSize(size - TEXT_SIZE_STEP)}><Minus size={16} aria-hidden="true" /></button>
          <output aria-live="polite" aria-label="Current text size">{size}%</output>
          <button type="button" aria-label="Increase text size" disabled={size >= MAX_TEXT_SIZE} onClick={() => setSize(size + TEXT_SIZE_STEP)}><Plus size={16} aria-hidden="true" /></button>
        </div>
        {!compact && <button type="button" className="sy-type-reset" onClick={reset}><RotateCcw size={15} aria-hidden="true" />Reset type</button>}
        {!compact && <span className="sy-type-note">Landing page and app. Hero unchanged.</span>}
      </div>
    </fieldset>
  )
}
