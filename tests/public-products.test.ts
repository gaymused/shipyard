import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PUBLIC_PRODUCTS, isPublicProductPath } from '@/lib/product-pages'
import { NAV_ITEMS } from '@/components/layout/navItems'

describe('isolated public products', () => {
  it('publishes implemented products without adding application navigation', () => {
    for (const product of PUBLIC_PRODUCTS) {
      expect(isPublicProductPath(product.path)).toBe(true)
      expect(NAV_ITEMS.some(item => String(item.href) === product.path)).toBe(false)
      expect(readFileSync(`app${product.path}/page.tsx`, 'utf8')).toContain('PublicFrame')
    }
    expect(isPublicProductPath('/networks/unknown')).toBe(false)
  })
  it('keeps public network interaction free of wallet and signing dependencies', () => {
    const source = readFileSync('components/networks/NetworksDirectory.tsx', 'utf8')
    expect(source).not.toMatch(/from ['"](?:wagmi|@reown|.*useWallet|.*useDeployStore)/)
    expect(source).toContain('/api/networks/read?')
    expect(source).toContain('AbortController')
  })
})
