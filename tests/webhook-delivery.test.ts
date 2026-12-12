import { createHmac, randomBytes } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import {
  decryptSecret,
  encryptSecret,
  receiverEndpoint,
  receiverOrigins,
  retryDelay,
  signingSecret
} from '@/lib/webhooks/security'
import { deliverWebhook, type Delivery } from '@/lib/webhooks/dispatch'
import { verifyWebhookSignature } from '@/lib/webhooks/verify'

const fixture = async () => {
  const configuration = {
    master: randomBytes(32).toString('base64url'),
    origins: receiverOrigins('https://receiver.example')
  }
  const secret = signingSecret()
  const delivery: Delivery = {
    id: crypto.randomUUID(),
    webhook_id: crypto.randomUUID(),
    workspace_id: crypto.randomUUID(),
    lease_token: crypto.randomUUID(),
    lease_until: new Date(Date.now() + 90000).toISOString(),
    topic: 'release.published',
    payload: { version: 1, type: 'release.published', data: { label: 'café' } }
  }
  const subscription = {
    endpoint: 'https://receiver.example/hook',
    paused: false,
    removed_at: null,
    encrypted_secret: await encryptSecret(secret, delivery.workspace_id, configuration.master)
  }
  return { configuration, secret, delivery, subscription }
}
describe('signed webhook delivery boundaries', () => {
  it('encrypts secrets with workspace-bound authenticated encryption', async () => {
    const f = await fixture()
    expect(f.subscription.encrypted_secret).not.toContain(f.secret)
    expect(
      await decryptSecret(
        f.subscription.encrypted_secret,
        f.delivery.workspace_id,
        f.configuration.master
      )
    ).toBe(f.secret)
    await expect(
      decryptSecret(f.subscription.encrypted_secret, crypto.randomUUID(), f.configuration.master)
    ).rejects.toThrow()
    await expect(
      decryptSecret(
        f.subscription.encrypted_secret,
        f.delivery.workspace_id,
        randomBytes(32).toString('base64url')
      )
    ).rejects.toThrow()
  })
  it('signs exact UTF-8 bytes with a stable idempotency key and does not follow redirects', async () => {
    const f = await fixture()
    const send = vi.fn(async () => new Response(null, { status: 204 }))
    expect(await deliverWebhook(f.delivery, f.subscription, f.configuration, send)).toMatchObject({
      outcome: 'delivered',
      status: 204
    })
    const [url, request] = send.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(f.subscription.endpoint)
    expect(request.redirect).toBe('manual')
    const headers = new Headers(request.headers),
      body = String(request.body)
    expect(headers.get('Idempotency-Key')).toBe(f.delivery.id)
    expect(JSON.parse(body).id).toBe(f.delivery.id)
    const signature = headers.get('Shipyard-Signature')!,
      timestamp = signature.split(',')[0].slice(2)
    const independent = createHmac('sha256', Buffer.from(f.secret.slice(6), 'base64url'))
      .update(timestamp + '.' + body)
      .digest('hex')
    expect(signature).toBe(`t=${timestamp},v1=${independent}`)
    expect(await verifyWebhookSignature(new TextEncoder().encode(body), signature, f.secret)).toBe(
      true
    )
    expect(
      await verifyWebhookSignature(new TextEncoder().encode(body + ' '), signature, f.secret)
    ).toBe(false)
    expect(
      await verifyWebhookSignature(
        new TextEncoder().encode(body),
        signature,
        f.secret,
        Date.now() + 360000
      )
    ).toBe(false)
    expect(body).not.toContain(f.secret)
  })
  it.each([
    [302, 'http-rejected'],
    [400, 'http-rejected'],
    [408, 'http-retry'],
    [425, 'http-retry'],
    [429, 'http-retry'],
    [503, 'http-retry']
  ])('classifies HTTP %s without retaining response content', async (status, outcome) => {
    const f = await fixture()
    const result = await deliverWebhook(
      f.delivery,
      f.subscription,
      f.configuration,
      async () =>
        new Response('secret receiver body', {
          status: Number(status),
          headers: { 'Retry-After': '600', Location: 'https://unregistered.invalid' }
        })
    )
    expect(result).toEqual({ outcome, status, delay: 600 })
    expect(JSON.stringify(result)).not.toContain('secret receiver')
  })
  it('does not send to removed, paused, unregistered or expired subscriptions', async () => {
    const f = await fixture(),
      send = vi.fn(async () => new Response(null, { status: 204 }))
    for (const subscription of [
      { ...f.subscription, removed_at: new Date().toISOString() },
      { ...f.subscription, paused: true },
      { ...f.subscription, endpoint: 'https://receiver.example.evil.invalid' }
    ]) {
      expect(
        (await deliverWebhook(f.delivery, subscription, f.configuration, send)).outcome
      ).not.toBe('delivered')
    }
    expect(
      (
        await deliverWebhook(
          { ...f.delivery, lease_until: new Date(0).toISOString() },
          f.subscription,
          f.configuration,
          send
        )
      ).outcome
    ).not.toBe('delivered')
    expect(send).not.toHaveBeenCalled()
  })
  it('keeps unknown network outcomes retryable without disclosing thrown credentials', async () => {
    const f = await fixture()
    expect(
      await deliverWebhook(f.delivery, f.subscription, f.configuration, async () => {
        throw new Error('secret receiver token')
      })
    ).toEqual({ outcome: 'network-error', status: null })
    const origins = receiverOrigins('https://receiver.example')
    for (const url of [
      'http://receiver.example',
      'https://receiver.example.evil.invalid',
      'https://user:secret@receiver.example',
      'https://receiver.example/?key=secret',
      'https://receiver.example/#fragment',
      'https://127.0.0.1'
    ])
      expect(() => receiverEndpoint(url, origins)).toThrow()
    expect(retryDelay('99999999')).toBe(86400)
    expect(retryDelay('invalid')).toBeNull()
  })
})
