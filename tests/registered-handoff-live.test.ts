import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { encodeEnvelope } from '@/lib/handoff/protocol'

describe.runIf(process.env.SHIPYARD_HANDOFF_REGISTERED_LIVE === '1')(
  'registered handoff durable transport',
  () => {
    it('separates review from polling, atomically claims, and returns a result exactly once', async () => {
      const base = new URL(process.env.SHIPYARD_PREVIEW_URL ?? 'http://localhost:3014')
      if (!['localhost', '127.0.0.1'].includes(base.hostname))
        throw new Error('Use the owned local preview.')
      const endpoint = new URL('/api/handoff/requests', base)
      const call = (body: Record<string, unknown>) =>
        fetch(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: base.origin },
          body: JSON.stringify(body)
        })
      const parameters = {
        action: 'write',
        network: 'studionet',
        address: '0x0BC33D9d73865ce316b9ff2654879e9E1F4ba92b',
        method: 'set_prefix',
        args: '["Transport qualification only"]',
        value: '0'
      }
      const registered = await call({ operation: 'register', v: 2, parameters })
      expect(registered.status, await registered.clone().text()).toBe(201)
      const request = await registered.json()
      expect(request.id).toMatch(/^[A-Za-z0-9_-]{43}$/)
      expect(new Set([request.id, request.reviewToken, request.pollToken]).size).toBe(3)
      expect(request.expiresAt - Date.now()).toBeLessThanOrEqual(600000)
      const reviewUrl = new URL(request.reviewUrl)
      expect([...reviewUrl.searchParams.keys()]).toEqual(['request'])
      expect(reviewUrl.searchParams.get('source')).toBeNull()
      expect(reviewUrl.hash).toContain('review=')
      expect(
        (await call({ operation: 'review', id: request.id, token: request.pollToken })).status
      ).toBe(409)
      expect(
        (await call({ operation: 'poll', id: request.id, token: request.reviewToken })).status
      ).toBe(410)
      const reviewed = await call({
        operation: 'review',
        id: request.id,
        token: request.reviewToken
      })
      expect(reviewed.status).toBe(200)
      const reviewedParameters = (await reviewed.json()).parameters
      expect(reviewedParameters).toMatchObject(parameters)
      expect(reviewedParameters.environmentId).toMatch(/^studionet:0x[0-9a-f]{64}$/)
      const claims = await Promise.all(
        Array.from({ length: 6 }, () =>
          call({ operation: 'claim', id: request.id, token: request.reviewToken })
        )
      )
      expect(claims.filter((r) => r.status === 200)).toHaveLength(1)
      expect(claims.filter((r) => r.status === 409)).toHaveLength(5)
      const { ticket } = await claims.find((r) => r.status === 200)!.json()
      expect(
        (await call({ operation: 'review', id: request.id, token: request.reviewToken })).status
      ).toBe(409)
      const payload = encodeEnvelope({
        v: 1,
        state: request.id,
        action: 'write',
        ok: false,
        error: {
          code: 'user_rejected',
          message: 'Synthetic transport qualification. No wallet was asked to sign.'
        }
      })
      expect(
        (await call({ operation: 'complete', id: request.id, token: request.reviewToken, payload }))
          .status
      ).toBe(409)
      expect(
        (await call({ operation: 'complete', id: request.id, token: ticket, payload })).status
      ).toBe(200)
      expect(
        (await call({ operation: 'complete', id: request.id, token: ticket, payload })).status
      ).toBe(409)
      const polls = await Promise.all(
        Array.from({ length: 6 }, () =>
          call({ operation: 'poll', id: request.id, token: request.pollToken })
        )
      )
      expect(polls.filter((r) => r.status === 200)).toHaveLength(1)
      expect(polls.filter((r) => r.status === 410)).toHaveLength(5)
      const result = await polls.find((r) => r.status === 200)!.json()
      expect(result.payload).toBe(payload)
      expect(result.verification).toContain('Independently verify')
      writeFileSync(
        '.qualification/phase9-registered-handoff-live.json',
        JSON.stringify(
          {
            complete: true,
            checkedAt: new Date().toISOString(),
            checks: [
              'server-generated 256-bit independent capabilities',
              'source and arguments absent from review query',
              'review and poll capabilities cannot substitute for each other',
              'six competing claims yield one winner',
              'claim ticket required for completion',
              'duplicate completion rejected',
              'six competing polls yield one result',
              'transport result explicitly requires independent verification'
            ],
            scope:
              'Real configured Redis and HTTP route; synthetic rejection envelope only, no signing request or network transaction. Capability secrets are omitted.'
          },
          null,
          2
        )
      )
    }, 120000)
  }
)
