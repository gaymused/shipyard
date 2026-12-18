import { readFileSync, writeFileSync } from 'node:fs'
import { privateKeyToAccount } from 'viem/accounts'
import { createSiweMessage } from 'viem/siwe'
import { describe, expect, it } from 'vitest'

describe.runIf(process.env.SHIPYARD_APPLICATION_LIVE === '1')(
  'deployer application publishing',
  () => {
    it('publishes a test application through a real signed session and rejects stale revisions', async () => {
      const base = new URL(process.env.SHIPYARD_PREVIEW_URL ?? 'http://localhost:3012')
      if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname))
        throw new Error('Use a local preview.')
      const account = privateKeyToAccount(
        JSON.parse(readFileSync('.qualification/studionet-test-account.json', 'utf8')).privateKey
      )
      const address = '0x0BC33D9d73865ce316b9ff2654879e9E1F4ba92b'
      const endpoint = new URL(`/api/applications?network=studionet&address=${address}`, base)
      const before = await fetch(endpoint)
      expect(before.status).toBe(200)
      const initial = await before.json()
      expect(initial.deployment.deployer.toLowerCase()).toBe(account.address.toLowerCase())
      const environmentId = initial.deployment.environmentId
      expect(environmentId).toMatch(/^studionet:0x[0-9a-f]{64}$/)
      const bound = await fetch(
        new URL(endpoint.href + '&environmentId=' + encodeURIComponent(environmentId))
      )
      expect(bound.status).toBe(200)
      expect((await bound.json()).deployment.id).toBe(initial.deployment.id)
      const other = await fetch(
        new URL(endpoint.href + '&environmentId=studionet:0x' + 'f'.repeat(64))
      )
      expect(other.status).toBe(200)
      expect(await other.json()).toEqual({ deployment: null, presentation: null })
      const challenge = await fetch(new URL('/api/auth/nonce', base))
      expect(challenge.status).toBe(200)
      const nonceCookie = challenge.headers
        .getSetCookie()
        .map((value) => value.split(';')[0])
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
        expirationTime: new Date(Date.now() + 300000)
      })
      const signed = await fetch(new URL('/api/auth/verify', base), {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: nonceCookie },
        body: JSON.stringify({ message, signature: await account.signMessage({ message }) })
      })
      expect(signed.status).toBe(200)
      const cookie = signed.headers
        .getSetCookie()
        .filter((value) => !value.includes('Max-Age=0'))
        .map((value) => value.split(';')[0])
        .join('; ')
      const presentation = {
        name: 'Shipyard Package Qualification',
        purpose:
          'A test deployment used to verify multi-file package interaction and publisher-configured application actions.',
        category: 'Qualification',
        maintenance: 'active',
        maintenanceNote: 'Test application; availability is not continuously monitored.',
        actions: [
          {
            method: 'get_value',
            label: 'Read test value',
            description: 'Read the current value stored by the package test contract.',
            readonly: true,
            inputs: []
          },
          {
            method: 'set_prefix',
            label: 'Set test value',
            description:
              'Update the prefix of this isolated package demonstration. No GEN is transferred to the contract.',
            readonly: false,
            inputs: [
              {
                name: 'prefix',
                label: 'Value prefix',
                help: 'Up to 100 characters. This updates test state only.',
                example: 'Updated'
              }
            ]
          }
        ]
      }
      const body = {
        network: 'studionet',
        address,
        environmentId,
        expectedRevision: initial.presentation?.revision ?? 0,
        presentation
      }
      const publish = () =>
        fetch(new URL('/api/applications', base), {
          method: 'PUT',
          headers: { 'content-type': 'application/json', cookie },
          body: JSON.stringify(body)
        })
      const saved = await publish()
      expect(saved.status, await saved.clone().text()).toBe(200)
      const result = await saved.json()
      expect(result.revision).toBe(body.expectedRevision + 1)
      await new Promise((resolve) => setTimeout(resolve, 2500))
      const stale = await publish()
      expect(stale.status, await stale.clone().text()).toBe(409)
      const current = await (await fetch(endpoint)).json()
      expect(current.presentation.presentation).toEqual(presentation)
      const catalog = await fetch(
        new URL(
          '/api/registry?network=studionet&sort=name&q=Shipyard%20Package%20Qualification',
          base
        )
      )
      expect(catalog.status).toBe(200)
      expect(await catalog.json()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            address: address.toLowerCase(),
            applicationName: presentation.name
          })
        ])
      )
      await fetch(new URL('/api/auth/logout', base), { method: 'POST', headers: { origin: base.origin, cookie } })
      writeFileSync(
        '.qualification/application-live.json',
        JSON.stringify(
          {
            checkedAt: new Date().toISOString(),
            address,
            revision: result.revision,
            signedPublisher: account.address,
            staleRevisionRejected: true,
            discoverableByName: true,
            scope:
              'Actual EOA SIWE and hosted deployment evidence; no vendor wallet UI or contract-state write.'
          },
          null,
          2
        )
      )
    }, 180000)
  }
)
