import { describe, expect, it } from 'vitest'
import { finalizeDocumentBootstrap } from '../lib/document-bootstrap'

describe('navigation bootstrap hydration compatibility', () => {
  it('initializes navigation state before removing only its unowned script node', () => {
    const source = 'Object.assign(((self[Symbol.for("vinext.navigationRuntime")]??={bootstrap:{}}).bootstrap.rsc??={}),{params:{},nav:{pathname:"/"}})'
    const html = `<head><script>${source}</script></head><body><main>Shipyard</main></body>`
    const result = finalizeDocumentBootstrap(html)
    expect(result).toContain(`${source};document.currentScript?.remove()</script>`)
    expect(result).toContain('<main>Shipyard</main>')
    expect(finalizeDocumentBootstrap(result)).toBe(result)
  })
  it('preserves application scripts, external modules, and flight payloads', () => {
    const html = '<script type="application/ld+json">{"name":"Shipyard"}</script><script src="/app.js"></script><script>self.flight.push("params:")</script>'
    expect(finalizeDocumentBootstrap(html)).toBe(html)
  })
  it('also removes the executed compatibility and completion bootstrap nodes', () => {
    for (const payload of ['{compatibilityId:"release"}', '{initialCacheKind:"dynamic"}']) {
      const source = `Object.assign(((self[Symbol.for("vinext.navigationRuntime")]??={bootstrap:{}}).bootstrap.rsc??={}),${payload})`
      expect(finalizeDocumentBootstrap(`<script>${source}</script>`)).toContain(`${source};document.currentScript?.remove()`)
    }
  })
})
