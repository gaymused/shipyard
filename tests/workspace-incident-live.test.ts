import { readFileSync, writeFileSync } from 'node:fs'
import { privateKeyToAccount } from 'viem/accounts'
import { createSiweMessage } from 'viem/siwe'
import { describe, expect, it } from 'vitest'
import { checkedAddress, createReadClient } from '@/lib/genlayer/client'

describe.runIf(process.env.SHIPYARD_OPERATIONS_LIVE === '1')(
  'publisher incident and next release journey',
  () => {
    it('creates, releases, uses, monitors, resolves an incident and publishes a subsequent release', async () => {
      const base = new URL(process.env.SHIPYARD_PREVIEW_URL ?? 'http://localhost:3014')
      if (!['localhost', '127.0.0.1'].includes(base.hostname))
        throw new Error('Use the owned local preview.')
      const original = JSON.parse(
        readFileSync('.qualification/phase8-hosted-workflow.json', 'utf8')
      )
      const funded = JSON.parse(readFileSync('.qualification/funded-qualification.json', 'utf8'))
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
      const signed = await fetch(new URL('/api/auth/verify', base), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: challenge.headers
            .getSetCookie()
            .map((x) => x.split(';')[0])
            .join('; ')
        },
        body: JSON.stringify({ message, signature: await account.signMessage({ message }) })
      })
      expect(signed.status).toBe(200)
      const cookie = signed.headers
        .getSetCookie()
        .filter((x) => !x.includes('Max-Age=0'))
        .map((x) => x.split(';')[0])
        .join('; ')
      const post = async (path: string, body: Record<string, unknown>, expected = 201) => {
        let response = await fetch(new URL(path, base), {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: base.origin, cookie },
          body: JSON.stringify(body)
        })
        // This particular request intentionally replays an already consumed
        // incident revision. It cannot mutate the accepted newer revision.
        // Preserve and retry one transient dependency failure for this negative
        // check only; never retry creation or a potentially accepted mutation.
        if (expected === 409 && response.status === 503) {
          const inspected = await fetch(
            new URL('/api/workspaces/incidents?workspaceId=' + String(body.workspaceId), base),
            { headers: { cookie } }
          )
          expect(inspected.status).toBe(200)
          const current = await inspected.json()
          expect(
            current.incidents.find((item: { id: string }) => item.id === body.incidentId).revision
          ).toBeGreaterThan(Number(body.revision))
          response = await fetch(new URL(path, base), {
            method: 'POST',
            headers: { 'content-type': 'application/json', origin: base.origin, cookie },
            body: JSON.stringify(body)
          })
        }
        expect(response.status).toBe(expected)
        return response.json()
      }
      const read = async (path: string) => {
        const response = await fetch(new URL(path, base), { headers: { cookie } })
        expect(response.status).toBe(200)
        return response.json()
      }
      try {
        const resumedWorkspace = process.env.SHIPYARD_OPERATIONS_RESUME_WORKSPACE
        const workspaceId =
          resumedWorkspace ??
          (
            await post('/api/workspaces', {
              action: 'create',
              name: 'Incident lifecycle qualification ' + new Date().toISOString()
            })
          ).id
        const existing = resumedWorkspace
          ? await read('/api/workspaces?workspaceId=' + workspaceId)
          : null
        if (existing) {
          expect(existing.workspace.role).toBe('owner')
          expect(existing.workspace.name).toMatch(/^Incident lifecycle qualification /)
          expect(existing.applications).toHaveLength(1)
          expect(existing.releases).toHaveLength(0)
        }
        const applicationId = existing
          ? existing.applications[0].id
          : (
              await post('/api/workspaces', {
                action: 'application',
                workspaceId,
                name: 'Recorded value application',
                description:
                  'Qualification journey using an existing source-bound contract; not customer retention evidence.'
              })
            ).id
        const configured = await read(
          `/api/workspaces/releases?workspaceId=${workspaceId}&deploymentId=${original.deploymentId}`
        )
        expect(
          configured.presentation,
          'Configure the owned deployment before publishing.'
        ).toBeTruthy()
        const releaseBody = {
          action: 'release',
          workspaceId,
          applicationId,
          deploymentId: original.deploymentId,
          presentationRevision: configured.presentation.revision,
          label: 'incident-1.0.0',
          notes: 'First source-bound release for the incident rehearsal.',
          documentation: 'Read the existing test value. Writes require independent fee review.',
          previousReleaseId: '',
          migrationReport: ''
        }
        const firstRelease = (await post('/api/workspaces', releaseBody)).id
        const workspace = await read('/api/workspaces?workspaceId=' + workspaceId)
        const record = workspace.releases.find((r: { id: string }) => r.id === firstRelease)
        expect(record.manifest.version).toBe(2)
        expect(record.manifest.presentation).toEqual(configured.presentation)
        expect(record.manifest.sourceHash).toBe(original.sourceHash)
        const address = record.manifest.deployment.address
        expect(address.toLowerCase()).toBe(funded.deployed.contractAddress.toLowerCase())
        const current = await (
          await createReadClient('studionet')
        ).readContract({ address: checkedAddress(address), functionName: 'get_value', args: [] })
        expect(current === 42 || current === 42n).toBe(true)
        const health = await read(
          '/api/workspaces/health?workspaceId=' + workspaceId + '&releaseId=' + firstRelease
        )
        expect(health).toMatchObject({
          status: 'matched',
          environment: 'matched',
          source: 'matched',
          schema: 'matched'
        })
        const sync = await post(
          '/api/transactions',
          { network: 'studionet', hash: funded.failed.hash },
          200
        )
        expect(sync).toMatchObject({ phase: 'failed', successful: false, receiptRecorded: true })
        const observed = await read('/api/workspaces?workspaceId=' + workspaceId)
        expect(
          observed.transactions.some(
            (tx: { tx_id: string; phase: string }) =>
              tx.tx_id === funded.failed.hash && tx.phase === 'failed'
          )
        ).toBe(true)
        const overview = await read('/api/workspaces/operations?workspaceId=' + workspaceId)
        expect(overview.phases.failed).toBeGreaterThan(0)
        expect(overview.settlement.covered).toBeGreaterThan(0)
        const incidentBody = {
          action: 'create',
          workspaceId,
          applicationId,
          releaseId: firstRelease,
          title: 'Recorded write execution failed',
          description:
            'Rehearsal report linked to a pre-existing unsuccessful network transaction.',
          severity: 'high',
          assignee: account.address,
          transactionId: funded.failed.hash
        }
        const incidentId = (await post('/api/workspaces/incidents', incidentBody)).id
        await post(
          '/api/workspaces/incidents',
          { ...incidentBody, releaseId: crypto.randomUUID() },
          400
        )
        const incidents = await read('/api/workspaces/incidents?workspaceId=' + workspaceId)
        expect(incidents.incidents[0]).toMatchObject({
          id: incidentId,
          status: 'investigating',
          revision: 1,
          evidence: {
            environmentId: sync.environmentId,
            transaction: { id: funded.failed.hash, phase: 'failed', successful: false }
          }
        })
        const update = {
          action: 'update',
          workspaceId,
          incidentId,
          revision: 1,
          status: 'identified',
          severity: 'high',
          assignee: account.address,
          message:
            'The recorded failure is an intentional error-path qualification, not proof of a successful write.'
        }
        expect((await post('/api/workspaces/incidents', update, 200)).id).toBe(2)
        await post('/api/workspaces/incidents', update, 409)
        await post(
          '/api/workspaces/incidents',
          {
            ...update,
            revision: 2,
            status: 'monitoring',
            severity: 'medium',
            message: 'Current read succeeded. Existing failure remains recorded.'
          },
          200
        )
        await post(
          '/api/workspaces/incidents',
          {
            ...update,
            revision: 3,
            status: 'resolved',
            severity: 'low',
            message: 'Rehearsal resolved. No blockchain state or original evidence was changed.'
          },
          200
        )
        const nextRelease = (
          await post('/api/workspaces', {
            ...releaseBody,
            label: 'incident-1.1.0',
            previousReleaseId: firstRelease,
            notes: 'Documented follow-up after incident review.',
            migrationReport:
              'Same source, same environment, same deployment. This is a documentation release and performs no state migration or blockchain rollback.'
          })
        ).id
        const finished = await read('/api/workspaces?workspaceId=' + workspaceId)
        expect(
          finished.releases.find((r: { id: string }) => r.id === nextRelease).manifest
            .previousRelease
        ).toMatchObject({
          releaseId: firstRelease,
          sourceChanged: false,
          environmentChanged: false
        })
        const history = await read(
          '/api/workspaces/history?workspaceId=' +
            workspaceId +
            '&section=incident&incidentId=' +
            incidentId
        )
        expect(history.rows).toHaveLength(4)
        expect(history.hasMore).toBe(false)
        expect(history.rows.map((r: { details: { status: string } }) => r.details.status)).toEqual([
          'resolved',
          'monitoring',
          'identified',
          'investigating'
        ])
        const audit = await read('/api/workspaces/history?workspaceId=' + workspaceId)
        expect(
          audit.rows.filter((r: { action: string }) => r.action === 'release.published')
        ).toHaveLength(2)
        const receipt = await read(
          '/api/receipts?environmentId=' + sync.environmentId + '&hash=' + funded.failed.hash
        )
        expect(receipt.observation).toMatchObject({ phase: 'failed', successful: false })
        writeFileSync(
          '.qualification/phase8-operations-live.json',
          JSON.stringify(
            {
              complete: true,
              checkedAt: new Date().toISOString(),
              workspaceId,
              applicationId,
              firstRelease,
              nextRelease,
              incidentId,
              checks: [
                'Actual EOA SIWE session',
                'Create workspace and immutable release from existing source-bound deployment',
                'Actual read-only contract use returned 42',
                'Existing failed transaction re-read and visible in workspace monitoring',
                'Incident bound to exact release environment and failed transaction',
                'Identified, monitoring and resolved updates recorded immutably',
                'Stale revision and foreign release rejected',
                'Subsequent release links predecessor and migration explanation',
                'Private history and public decision receipt preserve unsuccessful execution'
              ],
              scope:
                'Qualification journey with existing blockchain records; no new network transaction, paid model call, external notification, customer retention claim or production deployment.'
            },
            null,
            2
          )
        )
      } finally {
        await fetch(new URL('/api/auth/logout', base), { method: 'POST', headers: { origin: base.origin, cookie } })
      }
    }, 240000)
  }
)
