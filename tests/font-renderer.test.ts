import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createElement } from 'react'
import satori from 'satori'
import { describe, expect, it } from 'vitest'

// This WOFF1 fixture exercises the decompression path that WOFF2 and uncompressed
// fonts do not cover. It guards the scoped security override's API compatibility.
describe('metadata font decompression', () => {
  it('renders the same glyph paths through ESM and CommonJS Satori', async () => {
    const require = createRequire(import.meta.url)
    const commonjs = require('satori').default as typeof satori
    const data = readFileSync('tests/fixtures/fonts/SpaceGrotesk.woff')
    const element = createElement(
      'div',
      { style: { display: 'flex', fontFamily: 'Space Grotesk', fontSize: 32 } },
      'Shipyard 42'
    )
    const options = {
      width: 400,
      height: 100,
      fonts: [{ name: 'Space Grotesk', data, weight: 400 as const, style: 'normal' as const }],
    }
    const esm = await satori(element, options)
    expect(esm).toBe(await commonjs(element, options))
    expect(esm).toContain('<path')
    expect(esm).not.toMatch(/NaN|undefined/)
  }, 30_000)
})
