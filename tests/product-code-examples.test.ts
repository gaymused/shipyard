import { describe, expect, it, vi } from 'vitest'
import ts from 'typescript'
import { SDK_EXAMPLES } from '@/components/products/DeveloperPlayground'
import { readFileSync } from 'node:fs'

describe('copyable product code examples', () => {
  it('keeps each SDK tab self-contained, multiline and syntactically valid without fetching', () => {
    const fetch = vi.fn(() => { throw new Error('Code inspection must remain offline') })
    vi.stubGlobal('fetch', fetch)
    try {
      for (const [name, code] of Object.entries(SDK_EXAMPLES)) {
        expect(code.split('\n').length, name).toBeGreaterThan(5)
        expect(code, name).not.toContain('\\n')
        expect(code, name).toContain('import { createShipyardClient')
        expect(code, name).toContain('const shipyard = createShipyardClient(')
        const output = ts.transpileModule(code, { reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } })
        expect(output.diagnostics?.filter(item => item.category === ts.DiagnosticCategory.Error), name).toEqual([])
      }
      expect(SDK_EXAMPLES.Networks).toContain('await shipyard.networks()')
      expect(SDK_EXAMPLES.Capabilities).toContain('await shipyard.products()')
      expect(SDK_EXAMPLES.Observations).toContain("await shipyard.readBlockchain('genlayer-testnet')")
      expect(SDK_EXAMPLES.Observations).toContain('instanceof ShipyardError')
      expect(fetch).not.toHaveBeenCalled()
    } finally { vi.unstubAllGlobals() }
  })
  it('provides the payload and hashing import in the local messaging snippet', () => {
    const page = readFileSync('app/cross-chain/page.tsx', 'utf8')
    expect(page).toContain("import { keccak256 } from 'viem'")
    expect(page).toContain("const payload = 'Shipyard test message'")
    expect(page).not.toContain('\\\\n')
    expect(readFileSync('app/sdk/page.tsx', 'utf8')).not.toContain('\\\\n')
  })
})
