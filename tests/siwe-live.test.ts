import { mkdirSync, writeFileSync } from 'node:fs'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { createSiweMessage } from 'viem/siwe'
import { describe, expect, it } from 'vitest'

describe.runIf(process.env.SHIPYARD_SIWE_LIVE === '1')(
  'actual local server wallet sessions',
  () => {
    it(
      'issues, verifies, reads, rejects replay, and logs out a signed wallet session',
      async () => {
        const base = new URL(process.env.SHIPYARD_PREVIEW_URL ?? 'http://localhost:3012')
        if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname))
          throw new Error('Use only a local preview for session qualification.')
        const account = privateKeyToAccount(generatePrivateKey())
        const challenge = await fetch(new URL('/api/auth/nonce', base))
        expect(challenge.status).toBe(200)
        const nonceCookie = challenge.headers
          .getSetCookie()
          .map((cookie) => cookie.split(';')[0])
          .join('; ')
        const { nonce } = await challenge.json()
        const message = createSiweMessage({
          domain: base.host,
          address: account.address,
          uri: base.origin,
          version: '1',
          chainId: 61999,
          nonce,
          issuedAt: new Date(),
          expirationTime: new Date(Date.now() + 300_000)
        })
        const signature = await account.signMessage({ message })
        const verify = () =>
          fetch(new URL('/api/auth/verify', base), {
            method: 'POST',
            headers: { 'content-type': 'application/json', cookie: nonceCookie, origin: base.origin },
            body: JSON.stringify({ message, signature })
          })
        const signed = await verify()
        expect(signed.status).toBe(200)
        const sessionCookie = signed.headers
          .getSetCookie()
          .filter((cookie) => !cookie.includes('Max-Age=0'))
          .map((cookie) => cookie.split(';')[0])
          .join('; ')
        expect(sessionCookie).toContain('shipyard_session=')
        const current = await fetch(new URL('/api/auth/session', base), {
          headers: { cookie: sessionCookie }
        })
        expect(current.status).toBe(200)
        const identity = await current.json()
        expect(JSON.stringify(identity).toLowerCase()).toContain(account.address.toLowerCase())
        expect((await verify()).status).toBe(401)
        if (process.env.SHIPYARD_GENERATION_SERVICE_LIVE === '1') {
          const response = await fetch(new URL('/api/generate', base), {
            method: 'POST',
            headers: { 'content-type': 'application/json', cookie: sessionCookie },
            body: JSON.stringify({
              modelId: 'meta/muse-ember-1.1:free',
              network: 'studionet',
              description:
                'Create an integer counter initialized to zero. increment(amount) accepts only integers 1 through 100 and rejects totals above 10000 without changing state. Expose get_count. Include runnable unittest cases using the supplied test host for state changes, invalid inputs, boundaries, and rejected changes preserving state.'
            })
          })
          expect(response.status, await response.clone().text()).toBe(200)
          const result = await response.json()
          expect(result.model).toBe('meta/muse-ember-1.1:free')
          expect(result.reportedCost).toBe(0)
          expect(result.testsStatus).toBe('not-run')
          expect(result.validation.status).toBe('schema-checked')
          const output = '.qualification/generation-service'
          mkdirSync(output, { recursive: true })
          writeFileSync(output + '/local-preview-counter.contract.py', result.contract)
          writeFileSync(output + '/local-preview-counter.tests.py', result.tests)
          writeFileSync(
            output + '/result.json',
            JSON.stringify(
              {
                checkedAt: new Date().toISOString(),
                model: result.model,
                reportedCost: result.reportedCost,
                repaired: result.repaired,
                remaining: result.remaining,
                testsStatus: result.testsStatus,
                validation: result.validation
              },
              null,
              2
            )
          )
        }
        const logout = await fetch(new URL('/api/auth/logout', base), {
          method: 'POST',
          headers: { origin: base.origin, cookie: sessionCookie }
        })
        expect(logout.status).toBe(200)
        expect(
          logout.headers
            .getSetCookie()
            .some((cookie) => cookie.includes('shipyard_session=') && cookie.includes('Expires='))
        ).toBe(true)
        const anonymous = await fetch(new URL('/api/auth/session', base))
        expect(JSON.stringify(await anonymous.json()).toLowerCase()).not.toContain(
          account.address.toLowerCase()
        )
        const revoked = await fetch(new URL('/api/auth/session', base), {
          headers: { cookie: sessionCookie }
        })
        expect(await revoked.json()).toMatchObject({ address: null })
        writeFileSync(
          '.qualification/siwe-live.json',
          JSON.stringify(
            {
              checkedAt: new Date().toISOString(),
              server: base.origin,
              address: account.address,
              nonceIssued: true,
              signatureVerified: true,
              replayRejected: true,
              sessionRead: true,
              cookieClearedOnLogout: true,
              scope: 'EOA; contract-wallet execution remains separate'
            },
            null,
            2
          )
        )
      },
      process.env.SHIPYARD_GENERATION_SERVICE_LIVE === '1' ? 300_000 : 60_000
    )
  }
)
