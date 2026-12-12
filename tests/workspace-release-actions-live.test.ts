import { readFileSync, writeFileSync } from 'node:fs'
import { privateKeyToAccount } from 'viem/accounts'
import { createSiweMessage } from 'viem/siwe'
import { describe, expect, it } from 'vitest'
import { checkedAddress, createReadClient } from '@/lib/genlayer/client'

describe.runIf(process.env.SHIPYARD_RELEASE_ACTIONS_LIVE === '1')(
  'release-pinned application acceptance',
  () => {
    it('publishes reviewed actions through an actual wallet session and reads the existing contract', async () => {
      const base = new URL(process.env.SHIPYARD_PREVIEW_URL ?? 'http://localhost:3014')
      if (!['localhost', '127.0.0.1'].includes(base.hostname))
        throw new Error('Use the owned local preview.')
      const fixture = JSON.parse(readFileSync('.qualification/phase8-hosted-workflow.json', 'utf8'))
      const account = privateKeyToAccount(
        JSON.parse(readFileSync('.qualification/studionet-test-account.json', 'utf8')).privateKey
      )
      const challenge = await fetch(new URL('/api/auth/nonce', base))
      expect(challenge.status).toBe(200)
      const { nonce } = await challenge.json()
      const message = createSiweMessage({
        domain: base.host,
        address: account.address,
        uri: base.origin,
        version: '1',
        chainId: 61999,
        nonce,
        issuedAt: new Date(),
        expirationTime: new Date(Date.now() + 600000)
      })
      const verified = await fetch(new URL('/api/auth/verify', base), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: challenge.headers
            .getSetCookie()
            .map((value) => value.split(';')[0])
            .join('; ')
        },
        body: JSON.stringify({ message, signature: await account.signMessage({ message }) })
      })
      expect(verified.status).toBe(200)
      const cookie = verified.headers
        .getSetCookie()
        .filter((value) => !value.includes('Max-Age=0'))
        .map((value) => value.split(';')[0])
        .join('; ')
      const get = async (path: string) => {
        const response = await fetch(new URL(path, base), { headers: { cookie } })
        expect(response.status).toBe(200)
        return response.json()
      }
      const post = async (
        path: string,
        body: Record<string, unknown>,
        status = 201,
        method = 'POST'
      ) => {
        const response = await fetch(new URL(path, base), {
          method,
          headers: { 'content-type': 'application/json', origin: base.origin, cookie },
          body: JSON.stringify(body)
        })
        expect(response.status).toBe(status)
        return response.json()
      }
      const query = `workspaceId=${fixture.workspaceId}&deploymentId=${fixture.deploymentId}`
      let context = await get('/api/workspaces/releases?' + query)
      if (!context.presentation) {
        const saved = await post(
          '/api/applications',
          {
            address: context.deployment.address,
            network: context.deployment.network,
            environmentId: context.deployment.environmentId,
            expectedRevision: 0,
            presentation: {
              name: 'Shipyard qualification value',
              purpose: 'Read an existing test value. This is an owned qualification fixture.',
              category: 'Qualification',
              maintenance: 'active',
              maintenanceNote: 'Test deployment; no availability or security claim.',
              actions: [
                {
                  method: 'get_value',
                  label: 'Read test value',
                  description: 'Read-only action. No signature or transaction required.',
                  readonly: true,
                  inputs: []
                }
              ]
            }
          },
          200,
          'PUT'
        )
        expect(saved.revision).toBe(1)
        context = await get('/api/workspaces/releases?' + query)
      }
      expect(
        context.presentation.presentation.actions.some(
          (action: { method: string }) => action.method === 'get_value'
        )
      ).toBe(true)
      const releaseBody = {
        workspaceId: fixture.workspaceId,
        applicationId: fixture.applicationId,
        deploymentId: fixture.deploymentId,
        label: 'pinned-actions-' + Date.now(),
        notes: 'Reviewed immutable application configuration acceptance.',
        documentation:
          'Use Read test value without signing. Input examples, where configured, are preserved in this release.',
        previousReleaseId: fixture.releaseIds[1],
        migrationReport:
          'Same deployment and environment. Configuration is now pinned. No state transfer, contract upgrade or blockchain rollback.',
        presentationRevision: context.presentation.revision
      }
      const result = await post('/api/workspaces/releases', releaseBody)
      const path = `/api/workspaces/releases?workspaceId=${fixture.workspaceId}&releaseId=${result.id}`
      const snapshot = await get(path)
      expect(snapshot.release.manifest.version).toBe(2)
      expect(snapshot.presentation).toEqual(context.presentation)
      expect(snapshot.release.manifest.runtimeCheck).toMatchObject({
        source: 'matched',
        schema: 'matched'
      })
      expect((await fetch(new URL(path, base))).status).toBe(401)
      await post(
        '/api/workspaces/releases',
        {
          ...releaseBody,
          label: 'must-not-publish-' + Date.now(),
          presentationRevision: context.presentation.revision + 1
        },
        409
      )
      const read = await (
        await createReadClient('studionet')
      ).readContract({
        address: checkedAddress(snapshot.deployment.address),
        functionName: 'get_value',
        args: []
      })
      expect(read === 42 || read === 42n).toBe(true)
      // Owned short-lived session for the separate read-only browser acceptance.
      // Never print or commit this artifact.
      writeFileSync(
        '.qualification/release-actions-browser-session.json',
        JSON.stringify({ cookie, expiresAt: new Date(Date.now() + 300000).toISOString() })
      )
      writeFileSync(
        '.qualification/phase8-release-actions-live.json',
        JSON.stringify(
          {
            complete: true,
            checkedAt: new Date().toISOString(),
            workspaceId: fixture.workspaceId,
            releaseId: result.id,
            deploymentId: fixture.deploymentId,
            address: snapshot.deployment.address,
            environmentId: snapshot.deployment.environmentId,
            presentationRevision: snapshot.presentation.revision,
            readValue: 42,
            checks: [
              'actual SIWE',
              'private source-bound configuration review',
              'version 2 immutable manifest',
              'stale revision denied',
              'anonymous release read denied',
              'existing contract read'
            ],
            scope:
              'Owned hosted qualification records and read-only existing contract. No new chain transaction, paid model call, wallet vendor acceptance or production deployment.'
          },
          null,
          2
        )
      )
    }, 180000)
  }
)
