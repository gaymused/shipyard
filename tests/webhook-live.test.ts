import { createServer } from 'node:https'
import { readFileSync, writeFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import type { AddressInfo } from 'node:net'
import { privateKeyToAccount } from 'viem/accounts'
import { createSiweMessage } from 'viem/siwe'
import { describe, expect, it } from 'vitest'
import { verifyWebhookSignature } from '@/lib/webhooks/verify'
import { getSupabaseAdmin } from '@/lib/supabase/server'

describe.runIf(process.env.SHIPYARD_WEBHOOKS_LIVE === '1')('owned HTTPS webhook journey', () => {
  it('registers through actual SIWE, publishes a release, signs real TLS deliveries and retries idempotently', async () => {
    Object.assign(process.env, parseEnv(readFileSync('.env.local', 'utf8')))
    const base = new URL(process.env.SHIPYARD_PREVIEW_URL ?? 'http://localhost:3014')
    if (!['localhost', '127.0.0.1'].includes(base.hostname))
      throw new Error('Use the owned local preview.')
    const privateOptions = JSON.parse(
      readFileSync('.qualification/webhook-preview-private.json', 'utf8')
    )
    const fixture = JSON.parse(readFileSync('.qualification/phase8-hosted-workflow.json', 'utf8'))
    const account = privateKeyToAccount(
      JSON.parse(readFileSync('.qualification/studionet-test-account.json', 'utf8')).privateKey
    )
    const db = getSupabaseAdmin()
    const existing = await db.from('workspace_webhooks').select('id').is('removed_at', null)
    expect(existing.error).toBeNull()
    expect(existing.data).toHaveLength(0)
    let secret = '',
      calls = 0,
      processed = 0,
      expectedDelivery = '',
      cookie = '',
      workspace = '',
      hook = ''
    const seen = new Set<string>(),
      evidence: { id: string; status: number; signatureValid: boolean }[] = []
    const server = createServer(
      {
        key: readFileSync('.qualification/webhook-tls/receiver.key'),
        cert: readFileSync('.qualification/webhook-tls/receiver.crt')
      },
      async (req, res) => {
        try {
          const parts: Buffer[] = []
          let size = 0
          for await (const part of req) {
            size += part.length
            if (size > 16384) throw new Error('Oversized receiver body')
            parts.push(part)
          }
          const body = new Uint8Array(Buffer.concat(parts))
          const valid = await verifyWebhookSignature(
            body,
            String(req.headers['shipyard-signature'] ?? ''),
            secret
          )
          if (!valid) {
            res.writeHead(401).end()
            return
          }
          const data = JSON.parse(new TextDecoder().decode(body)),
            id = String(req.headers['shipyard-delivery-id'])
          if (
            data.id !== id ||
            req.headers['idempotency-key'] !== id ||
            data.workspaceId !== workspace ||
            data.type !== 'release.published'
          ) {
            res.writeHead(400).end()
            return
          }
          calls++
          // Process before the first failed acknowledgement. The next attempt
          // must reuse this ID, allowing the receiver to suppress duplicate work.
          if (!seen.has(id)) {
            seen.add(id)
            processed++
          }
          expectedDelivery ||= id
          if (id !== expectedDelivery) {
            res.writeHead(400).end()
            return
          }
          const status = calls === 1 ? 503 : 204
          evidence.push({ id, status, signatureValid: valid })
          res.writeHead(status, { 'Retry-After': '1' }).end()
        } catch {
          res.writeHead(400).end()
        }
      }
    )
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(3443, '127.0.0.1', () => resolve())
    })
    expect((server.address() as AddressInfo).port).toBe(3443)
    try {
      // Both processes trust only the generated test certificate through
      // NODE_EXTRA_CA_CERTS. No TLS-verification flag is disabled.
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
            .map((x) => x.split(';')[0])
            .join('; ')
        },
        body: JSON.stringify({ message, signature: await account.signMessage({ message }) })
      })
      expect(verified.status).toBe(200)
      cookie = verified.headers
        .getSetCookie()
        .filter((x) => !x.includes('Max-Age=0'))
        .map((x) => x.split(';')[0])
        .join('; ')
      async function post(path: string, body: Record<string, unknown>, expected = 201) {
        const response = await fetch(new URL(path, base), {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: base.origin, cookie },
          body: JSON.stringify(body)
        })
        expect(response.status).toBe(expected)
        return response.json()
      }
      workspace = (
        await post('/api/workspaces', {
          action: 'create',
          name: 'HTTPS webhook qualification ' + new Date().toISOString()
        })
      ).id
      const created = await post('/api/workspaces/webhooks', {
        action: 'create',
        workspaceId: workspace,
        label: 'Owned local HTTPS receiver',
        endpoint: 'https://localhost:3443/hook',
        topics: ['release.published']
      })
      hook = created.id
      secret = created.signingSecret
      expect(/^whsec_[A-Za-z0-9_-]{43}$/.test(secret)).toBe(true)
      writeFileSync(
        '.qualification/phase8-webhooks-live-pending.json',
        JSON.stringify(
          {
            workspaceId: workspace,
            hookId: hook,
            scope: 'Owned local receiver fixture; remove subscription after qualification.'
          },
          null,
          2
        )
      )
      const list = await fetch(new URL('/api/workspaces/webhooks?workspaceId=' + workspace, base), {
        headers: { cookie }
      })
      expect(list.status).toBe(200)
      const listed = await list.json()
      expect(listed.subscriptions).toHaveLength(1)
      expect(JSON.stringify(listed)).not.toContain(secret)
      const wrongOrigin = await fetch(new URL('/api/workspaces/webhooks', base), {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://foreign.invalid', cookie },
        body: JSON.stringify({ action: 'pause', workspaceId: workspace, id: hook })
      })
      expect(wrongOrigin.status).toBe(403)
      const application = (
        await post('/api/workspaces', {
          action: 'application',
          workspaceId: workspace,
          name: 'Release notification fixture',
          description: 'Qualification record, not customer usage.'
        })
      ).id
      const configuredResponse = await fetch(
        new URL(
          `/api/workspaces/releases?workspaceId=${workspace}&deploymentId=${fixture.deploymentId}`,
          base
        ),
        { headers: { cookie } }
      )
      expect(configuredResponse.status).toBe(200)
      const configured = await configuredResponse.json()
      expect(
        configured.presentation,
        'Configure the owned deployment before publishing.'
      ).toBeTruthy()
      const release = await post('/api/workspaces', {
        action: 'release',
        workspaceId: workspace,
        applicationId: application,
        deploymentId: fixture.deploymentId,
        presentationRevision: configured.presentation.revision,
        label: 'https-1.0.0',
        notes: 'Actual HTTPS notification qualification.',
        documentation: 'Existing source-bound deployment; no new transaction.',
        previousReleaseId: '',
        migrationReport: ''
      })
      expect(release.id).toBeTruthy()
      const dispatch = async () => {
        const response = await fetch(new URL('/api/cron/webhooks', base), {
          headers: { authorization: 'Bearer ' + privateOptions.cron }
        })
        expect(response.status).toBe(200)
        return response.json()
      }
      expect((await fetch(new URL('/api/cron/webhooks', base))).status).toBe(401)
      expect(await dispatch()).toMatchObject({ claimed: 1, delivered: 0, deferred: 1 })
      expect(calls).toBe(1)
      const queued = await db
        .from('workspace_webhook_deliveries')
        .select('state,next_attempt_at')
        .eq('id', expectedDelivery)
        .single()
      expect(queued.error).toBeNull()
      expect(queued.data?.state).toBe('retry')
      const delay = Date.parse(queued.data!.next_attempt_at) - Date.now() + 200
      expect(delay).toBeGreaterThan(0)
      expect(delay).toBeLessThan(35000)
      await new Promise((resolve) => setTimeout(resolve, delay))
      expect(await dispatch()).toMatchObject({ claimed: 1, delivered: 1, deferred: 0 })
      expect(calls).toBe(2)
      expect(processed).toBe(1)
      expect(await dispatch()).toMatchObject({ claimed: 0, delivered: 0 })
      const history = await db
        .from('workspace_webhook_attempts')
        .select('attempt,outcome,http_status')
        .eq('delivery_id', expectedDelivery)
        .order('attempt')
      expect(history.error).toBeNull()
      expect(history.data).toEqual([
        { attempt: 1, outcome: 'http-retry', http_status: 503 },
        { attempt: 2, outcome: 'delivered', http_status: 204 }
      ])
      writeFileSync(
        '.qualification/phase8-webhooks-live.json',
        JSON.stringify(
          {
            complete: true,
            checkedAt: new Date().toISOString(),
            workspaceId: workspace,
            webhookId: hook,
            releaseId: release.id,
            deliveryId: expectedDelivery,
            checks: [
              'Actual EOA SIWE and same-origin management',
              'Signing secret returned once and omitted from history',
              'Immutable release trigger produced durable delivery',
              'Real HTTPS request with certificate verification',
              'Exact-body HMAC independently verified by receiver',
              '503 retried after actual bounded backoff',
              'Stable delivery ID prevented duplicate processing',
              'Durable attempt and HTTP acknowledgement history',
              'Anonymous scheduler request denied'
            ],
            evidence,
            scope:
              'Owned loopback HTTPS receiver and qualification records only. No external notifications, blockchain transaction, paid model call or remote scheduler acceptance.'
          },
          null,
          2
        )
      )
    } finally {
      if (hook && cookie) {
        const removed = await fetch(new URL('/api/workspaces/webhooks', base), {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: base.origin, cookie },
          body: JSON.stringify({ action: 'remove', workspaceId: workspace, id: hook })
        })
        expect(removed.status).toBe(200)
        const stored = await db
          .from('workspace_webhooks')
          .select('encrypted_secret,removed_at')
          .eq('id', hook)
          .single()
        expect(stored.error).toBeNull()
        expect(stored.data?.encrypted_secret).toBeNull()
        expect(stored.data?.removed_at).toBeTruthy()
      }
      if (cookie)
        await fetch(new URL('/api/auth/logout', base), { method: 'POST', headers: { origin: base.origin, cookie } })
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  }, 240000)
})
