import { describe, expect, it } from 'vitest'
import { runInNewContext } from 'node:vm'
import { THEME_BOOTSTRAP } from '../lib/appearance-bootstrap'
import { defaultTypography, parseTypography, TYPOGRAPHY_BOOTSTRAP } from '../lib/typography'

describe('saved typography', () => {
  it('retains defaults when storage is missing or malformed', () => {
    for (const value of [null, '', '{', 'null', '[]', '42', '{"font":"unknown"}']) {
      expect(parseTypography(value)).toEqual(defaultTypography())
    }
  })
  it('retains independent sizes and bounds unexpected input', () => {
    expect(parseTypography(JSON.stringify({ font: 'grotesk', sizes: { inter: 110, grotesk: 124, system: -1, serif: '125' } }))).toEqual({ font: 'grotesk', sizes: { inter: 110, grotesk: 125, system: 90, serif: 100 } })
  })
  it('keeps pre-paint preferences consistent with hydrated preferences', () => {
    for (const raw of [null, '{', JSON.stringify({ font: 'serif', sizes: { serif: 123 } }), JSON.stringify({ font: 'invalid', sizes: { inter: 10000 } })]) {
      const values: Record<string, string> = {}
      const root = { dataset: {} as Record<string, string>, style: { setProperty: (key: string, value: string) => { values[key] = value } } }
      runInNewContext(TYPOGRAPHY_BOOTSTRAP, { localStorage: { getItem: () => raw }, document: { documentElement: root } })
      const expected = parseTypography(raw)
      expect(root.dataset.font || 'inter').toBe(expected.font)
      expect(values['--sy-text-scale'] || '1').toBe(String(expected.sizes[expected.font] / 100))
    }
  })
  it('executes appearance and typography bootstraps together without chaining calls', () => {
    const root = { dataset: {} as Record<string, string>, style: { colorScheme: '', setProperty: () => {} }, classList: { toggle: () => {} } }
    expect(() => runInNewContext(THEME_BOOTSTRAP + ';' + TYPOGRAPHY_BOOTSTRAP, {
      localStorage: { getItem: () => null }, document: { documentElement: root }, matchMedia: () => ({ matches: false }),
    })).not.toThrow()
    expect(root.dataset).toEqual({ theme: 'light', font: 'inter' })
  })
  it('does not block rendering when browser storage is denied', () => {
    expect(() => runInNewContext(TYPOGRAPHY_BOOTSTRAP, { localStorage: { getItem: () => { throw new Error('Denied') } } })).not.toThrow()
  })
})
