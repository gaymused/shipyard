import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { takeReviewCapability } from '@/lib/handoff/review-capability'
it('takes one bounded capability and removes it from retained URL while preserving unrelated navigation', () => {
  const token = 'a'.repeat(43)
  expect(takeReviewCapability(`https://shipyard.test/handoff?request=one#review=${token}&section=details`))
    .toEqual({ token, cleanUrl: '/handoff?request=one#section=details', present: true })
  for (const fragment of ['review=short', `review=${token}&review=${token}`, 'section=details'])
    expect(takeReviewCapability('https://shipyard.test/handoff#'+fragment).token).toBeNull()
  expect(takeReviewCapability(`https://shipyard.test/handoff#review=short`).cleanUrl).toBe('/handoff')
  expect(takeReviewCapability(`https://shipyard.test/handoff#%72eview=${token}`).cleanUrl).toBe('/handoff')
  expect(takeReviewCapability('https://shipyard.test/handoff#section=some%20value')).toEqual({ token: null, present: false, cleanUrl: '/handoff#section=some%20value' })
})
it('does not persist or restore review credentials and enforces independent document restrictions', async () => {
  const source = readFileSync('app/handoff/page.tsx','utf8')
  expect(source).not.toMatch(/sessionStorage\.(setItem|getItem)/)
  expect(source).toContain('sessionStorage.removeItem(storageKey)')
  const { default: config } = await import('../next.config.js')
  const policy = (await config.headers())[0].headers.find(header => header.key === 'Content-Security-Policy')?.value
  expect(policy).toContain("base-uri 'self'")
  expect(policy).toContain("object-src 'none'")
})
