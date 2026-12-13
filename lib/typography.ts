export const TYPOGRAPHY_KEY = 'shipyard:typography'
export const FONT_OPTIONS = [
  { id: 'inter', label: 'Inter (default)' },
  { id: 'grotesk', label: 'Space Grotesk' },
  { id: 'system', label: 'System sans' },
  { id: 'serif', label: 'Georgia' },
] as const
export type FontChoice = (typeof FONT_OPTIONS)[number]['id']
export const MIN_TEXT_SIZE = 90
export const MAX_TEXT_SIZE = 125
export const TEXT_SIZE_STEP = 5
export type Typography = { font: FontChoice; sizes: Record<FontChoice, number> }
export function defaultTypography(): Typography {
  return { font: 'inter', sizes: { inter: 100, grotesk: 100, system: 100, serif: 100 } }
}
export function parseTypography(raw: string | null): Typography {
  const result = defaultTypography()
  try {
    const value = JSON.parse(raw || 'null')
    if (!value || typeof value !== 'object') return result
    if (FONT_OPTIONS.some(option => option.id === value.font)) result.font = value.font
    for (const { id } of FONT_OPTIONS) {
      const size = value.sizes?.[id]
      if (typeof size === 'number' && Number.isFinite(size)) {
        result.sizes[id] = Math.max(MIN_TEXT_SIZE, Math.min(MAX_TEXT_SIZE, Math.round(size / TEXT_SIZE_STEP) * TEXT_SIZE_STEP))
      }
    }
  } catch { /* Invalid or unavailable storage falls back to the original typography. */ }
  return result
}

// Plain module: the document head must never import a client module.
// Only validated IDs and bounded numbers are written to the DOM.
export const TYPOGRAPHY_BOOTSTRAP = `(function(){try{var v=JSON.parse(localStorage.getItem('${TYPOGRAPHY_KEY}')||'null');var f=v&&${JSON.stringify(FONT_OPTIONS.map(option => option.id))}.includes(v.font)?v.font:'inter';var n=v&&v.sizes&&v.sizes[f];n=typeof n==='number'&&isFinite(n)?Math.max(${MIN_TEXT_SIZE},Math.min(${MAX_TEXT_SIZE},Math.round(n/${TEXT_SIZE_STEP})*${TEXT_SIZE_STEP})):100;document.documentElement.dataset.font=f;document.documentElement.style.setProperty('--sy-text-scale',String(n/100))}catch(e){}})()`
