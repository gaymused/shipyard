import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import BridgeExperience from '@/components/products/BridgeExperience'
import GuardianExperience from '@/components/products/GuardianExperience'
import { QUALIFIED_EXECUTION_ROUTES } from '@/lib/guardian/policy'

describe('read-only product workbench boundaries', () => {
  it('renders unavailable transfer with semantic disable and no data requests', () => {
    const network = vi.fn(() => { throw new Error('Rendering cannot request a quote') })
    vi.stubGlobal('fetch', network)
    try {
      const markup = renderToStaticMarkup(createElement(BridgeExperience))
      expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Transfer unavailable<\/button>/)
      expect(markup).toContain('Interface demonstration')
      expect(markup).toContain('No wallet, quote request or transaction')
      expect(markup).toContain('Token mapping')
      expect(markup).toContain('Unqualified')
      expect(network).not.toHaveBeenCalled()
      expect(QUALIFIED_EXECUTION_ROUTES).toEqual([])
    } finally { vi.unstubAllGlobals() }
  })

  it('evaluates an offline denied fixture without registering it as operational', () => {
    const originalInventory = JSON.stringify(QUALIFIED_EXECUTION_ROUTES)
    const network = vi.fn(() => { throw new Error('Local inspection cannot fetch evidence') })
    vi.stubGlobal('fetch', network)
    try {
      const markup = renderToStaticMarkup(createElement(GuardianExperience))
      expect(markup).toContain('Offline demonstration')
      expect(markup).toContain('Transaction denied')
      expect(markup).toContain('account-recipient-or-target-mismatch')
      expect(markup).toContain('Synthetic, never operational')
      expect(markup).toContain('No signing, network request or operational evidence')
      expect(network).not.toHaveBeenCalled()
      expect(JSON.stringify(QUALIFIED_EXECUTION_ROUTES)).toBe(originalInventory)
    } finally { vi.unstubAllGlobals() }
  })
})
