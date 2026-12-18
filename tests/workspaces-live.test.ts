import { readFileSync, writeFileSync } from 'node:fs'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { createSiweMessage } from 'viem/siwe'
import { describe, expect, it } from 'vitest'

describe.runIf(process.env.SHIPYARD_WORKSPACES_LIVE === '1')(
  'hosted workspace publisher journey',
  () => {
    it('creates a private workspace, delegates publishing, releases exact evidence, and revokes access', async () => {
      const base = new URL(process.env.SHIPYARD_PREVIEW_URL ?? 'http://localhost:3014')
      if (!['localhost', '127.0.0.1'].includes(base.hostname))
        throw new Error('Use the owned local preview.')
      const account = privateKeyToAccount(
        JSON.parse(readFileSync('.qualification/studionet-test-account.json', 'utf8')).privateKey
      )
      const editor = privateKeyToAccount(generatePrivateKey())
      const viewer = privateKeyToAccount(generatePrivateKey())
      const stranger = privateKeyToAccount(generatePrivateKey())
      async function session(wallet: typeof account) {
        const challenge = await fetch(new URL('/api/auth/nonce', base))
        expect(challenge.status).toBe(200)
        const { nonce } = await challenge.json()
        const message = createSiweMessage({
          domain: base.host,
          address: wallet.address,
          uri: base.origin,
          version: '1',
          chainId: 61999,
          nonce,
          issuedAt: new Date(),
          expirationTime: new Date(Date.now() + 300000)
        })
        const verified = await fetch(new URL('/api/auth/verify', base), {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            cookie: challenge.headers
              .getSetCookie()
              .map((v) => v.split(';')[0])
              .join('; ')
          },
          body: JSON.stringify({ message, signature: await wallet.signMessage({ message }) })
        })
        expect(verified.status).toBe(200)
        return verified.headers
          .getSetCookie()
          .filter((v) => !v.includes('Max-Age=0'))
          .map((v) => v.split(';')[0])
          .join('; ')
      }
      const ownerCookie = await session(account)
      const editorCookie = await session(editor)
      const viewerCookie = await session(viewer)
      const strangerCookie = await session(stranger)
      const url = new URL('/api/workspaces', base)
      async function post(cookie: string, body: Record<string, unknown>, expected = 201) {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: base.origin, cookie },
          body: JSON.stringify(body)
        })
        expect(response.status, await response.clone().text()).toBe(expected)
        return response.json()
      }
      const address = '0x2da9469b932a1317386638b941fb30b5b825a32e'
      const sourceEvidence = await (
        await fetch(new URL('/api/verify?network=studionet&address=' + address, base))
      ).json()
      expect(sourceEvidence.source, 'Recorded source must be available.').toBeTruthy()
      const match = await fetch(new URL('/api/verify', base), {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: ownerCookie },
        body: JSON.stringify({ address, network: 'studionet', source: sourceEvidence.source })
      })
      expect(match.status, await match.clone().text()).toBe(200)
      const recorded = await (
        await fetch(
          new URL(
            `/api/applications?network=studionet&address=${address}&environmentId=${encodeURIComponent(sourceEvidence.environmentId)}`,
            base
          )
        )
      ).json()
      expect(recorded.deployment.deployer.toLowerCase()).toBe(account.address.toLowerCase())
      expect(recorded.deployment.sourceMatched).toBe(true)
      expect((await fetch(url)).status).toBe(401)
      const created = await post(ownerCookie, {
        action: 'create',
        name: 'Publisher workflow qualification'
      })
      const workspaceId = created.id
      const detailUrl = new URL(`/api/workspaces?workspaceId=${workspaceId}`, base)
      const read = (cookie: string) => fetch(detailUrl, { headers: { cookie } })
      expect((await read(strangerCookie)).status).toBe(403)
      for (const [wallet, role] of [
        [editor.address, 'editor'],
        [viewer.address, 'viewer']
      ])
        await post(ownerCookie, { action: 'member', workspaceId, wallet, role })
      await post(
        viewerCookie,
        { action: 'application', workspaceId, name: 'Rejected edit', description: '' },
        403
      )
      const application = await post(editorCookie, {
        action: 'application',
        workspaceId,
        name: 'Release qualification application',
        description:
          'Actual hosted release evidence, access control, and source download qualification. Test records, not customer usage.'
      })
      const configured = await (
        await fetch(
          new URL(
            `/api/workspaces/releases?workspaceId=${workspaceId}&deploymentId=${recorded.deployment.id}`,
            base
          ),
          { headers: { cookie: editorCookie } }
        )
      ).json()
      expect(
        configured.presentation,
        'Configure the owned qualification deployment before publishing.'
      ).toBeTruthy()
      const releaseBody = {
        action: 'release',
        workspaceId,
        applicationId: application.id,
        deploymentId: recorded.deployment.id,
        presentationRevision: configured.presentation.revision,
        label: '1.0.0',
        notes: 'First release bound to an existing source-matched qualification deployment.',
        documentation:
          'Review the recorded deployment, environment, source, and current runtime actions before use. Fee-reviewed writes require a compatible wallet and test GEN.',
        previousReleaseId: '',
        migrationReport: ''
      }
      const release = await post(editorCookie, releaseBody)
      await post(editorCookie, releaseBody, 409)
      const next = await post(editorCookie, {
        ...releaseBody,
        label: '1.1.0',
        previousReleaseId: release.id,
        notes: 'Rehearsed subsequent release against the same confirmed deployment.',
        migrationReport:
          'Same source and environment. This release changes documentation only. No state transfer, upgrade, redeployment, or blockchain rollback occurs.'
      })
      const snapshot = await (await read(viewerCookie)).json()
      expect(snapshot.releases).toHaveLength(2)
      expect(
        snapshot.audit.filter((e: { action: string }) => e.action === 'release.published')
      ).toHaveLength(2)
      const manifest = snapshot.releases.find((r: { id: string }) => r.id === next.id).manifest
      expect(manifest.previousRelease).toMatchObject({
        releaseId: release.id,
        sourceChanged: false,
        environmentChanged: false
      })
      expect(manifest.deploymentSdk).toBeNull()
      const source = await fetch(
        new URL(`/api/workspaces?workspaceId=${workspaceId}&releaseId=${release.id}`, base),
        { headers: { cookie: viewerCookie } }
      )
      expect(source.status).toBe(200)
      const sourceBody = await source.json()
      const { createHash } = await import('node:crypto')
      expect('0x' + createHash('sha256').update(sourceBody.source).digest('hex')).toBe(
        manifest.sourceHash
      )
      await post(
        viewerCookie,
        { action: 'member', workspaceId, wallet: stranger.address, role: 'editor' },
        403
      )
      await post(ownerCookie, {
        action: 'member',
        workspaceId,
        wallet: editor.address,
        role: 'remove'
      })
      expect((await read(editorCookie)).status).toBe(403)
      await post(editorCookie, { ...releaseBody, label: '2.0.0' }, 403)
      expect(
        (
          await fetch(url, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              origin: 'https://invalid.example',
              cookie: ownerCookie
            },
            body: JSON.stringify({ action: 'create', name: 'Rejected origin' })
          })
        ).status
      ).toBe(403)
      for (const cookie of [ownerCookie, editorCookie, viewerCookie, strangerCookie])
        await fetch(new URL('/api/auth/logout', base), { method: 'POST', headers: { origin: base.origin, cookie } })
      writeFileSync(
        '.qualification/phase8-hosted-workflow.json',
        JSON.stringify(
          {
            complete: true,
            checkedAt: new Date().toISOString(),
            workspaceId,
            applicationId: application.id,
            releaseIds: [release.id, next.id],
            deploymentId: recorded.deployment.id,
            sourceHash: manifest.sourceHash,
            checks: [
              'actual signed EOA sessions',
              'private boundaries and viewer restrictions',
              'editor creates application and immutable release',
              'duplicate label rejected',
              'subsequent release comparison',
              'download reproduces exact source hash',
              'membership revocation',
              'cross-origin mutation rejected'
            ],
            scope:
              'Hosted application records and existing confirmed deployment; no new network transaction, paid model call, vendor wallet signing, or production rollout.'
          },
          null,
          2
        )
      )
    }, 180000)
  }
)
