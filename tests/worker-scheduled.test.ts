import { beforeEach, describe, expect, it, vi } from 'vitest'

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }))

vi.mock('vinext/server/fetch-handler', () => ({
  default: { fetch: fetchMock }
}))

import worker from '../worker'

const controller = {
  scheduledTime: Date.now(),
  cron: '10 0 * * *',
  noRetry: vi.fn()
}

const ctx = {
  waitUntil: vi.fn(),
  passThroughOnException: vi.fn(),
  props: {}
}

const completedRollup = {
  ok: true,
  records: { examined: 2, confirmed: 0, rejected: 0, pending: 2, errors: 0 },
  retention: { configured: false, deleted: 0 },
  alertRetention: { deleted: 0 },
  addressIndex: { claimed: false, processed: 0 }
}

beforeEach(() => {
  fetchMock.mockReset()
})

describe('Cloudflare scheduled job handler', () => {
  it('calls the rollup route in-process on the canonical production host', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(completedRollup), { status: 200 }))

    await worker.scheduled(controller, { CRON_SECRET: 'test-cron-secret' }, ctx)

    expect(fetchMock).toHaveBeenCalledOnce()
    const request = fetchMock.mock.calls[0][0] as Request
    expect(request.url).toBe('https://genshipyard.com/api/cron/rollup')
    expect(request.headers.get('authorization')).toBe('Bearer test-cron-secret')
  })

  it('fails the invocation when the rollup route is unsuccessful', async () => {
    fetchMock.mockResolvedValue(new Response('redirect', { status: 308 }))

    await expect(
      worker.scheduled(controller, { CRON_SECRET: 'test-cron-secret' }, ctx)
    ).rejects.toThrow('Scheduled rollup job failed with status 308')
  })
  it('dispatches the minute webhook job without running the daily rollup', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }))
    await worker.scheduled(
      { ...controller, cron: '* * * * *' },
      { CRON_SECRET: 'test-cron-secret' },
      ctx
    )
    expect(fetchMock).toHaveBeenCalledOnce()
    expect((fetchMock.mock.calls[0][0] as Request).url).toBe(
      'https://genshipyard.com/api/cron/webhooks'
    )
  })
  it('rejects unknown schedules and missing authentication before dispatch', async () => {
    await expect(
      worker.scheduled({ ...controller, cron: '*/5 * * * *' }, { CRON_SECRET: 'test' }, ctx)
    ).rejects.toThrow('Unsupported Shipyard schedule')
    await expect(worker.scheduled(controller, { CRON_SECRET: '' }, ctx)).rejects.toThrow(
      'authentication'
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it.each(['records', 'retention', 'alertRetention', 'addressIndex'])(
    'exposes unavailable %s as a failed invocation even after an HTTP 200',
    async (part) => {
      fetchMock.mockResolvedValue(
        new Response(JSON.stringify({ ...completedRollup, [part]: { unavailable: true } }))
      )
      await expect(
        worker.scheduled(controller, { CRON_SECRET: 'test-cron-secret' }, ctx)
      ).rejects.toThrow(`Scheduled rollup job incomplete: ${part}`)
      expect(fetchMock).toHaveBeenCalledOnce()
    }
  )
  it.each(['not json', '{}', 'null'])(
    'rejects an invalid completion record without treating it as success',
    async (body) => {
      fetchMock.mockResolvedValue(new Response(body))
      await expect(
        worker.scheduled(controller, { CRON_SECRET: 'test-cron-secret' }, ctx)
      ).rejects.toThrow('invalid completion record')
    }
  )
  it('permits a later recovered invocation and rejects a skipped scheduled task', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ...completedRollup, addressIndex: { skipped: true } }))
      )
      .mockResolvedValueOnce(new Response(JSON.stringify(completedRollup)))
    await expect(
      worker.scheduled(controller, { CRON_SECRET: 'test-cron-secret' }, ctx)
    ).rejects.toThrow('incomplete: addressIndex')
    await expect(
      worker.scheduled(controller, { CRON_SECRET: 'test-cron-secret' }, ctx)
    ).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it.each([
    { part: 'records', value: { examined: 2, confirmed: 1, errors: 1 } },
    { part: 'addressIndex', value: { claimed: true, processed: 0, reason: 'rpc-unavailable' } }
  ])('rejects a partial $part batch without discarding completed work', async ({ part, value }) => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ ...completedRollup, [part]: value })))
    await expect(
      worker.scheduled(controller, { CRON_SECRET: 'test-cron-secret' }, ctx)
    ).rejects.toThrow(`incomplete: ${part}`)
    expect(fetchMock).toHaveBeenCalledOnce()
  })
  it.each([undefined, []])('rejects a missing or malformed task record', async (value) => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ ...completedRollup, records: value }))
    )
    await expect(
      worker.scheduled(controller, { CRON_SECRET: 'test-cron-secret' }, ctx)
    ).rejects.toThrow('incomplete: records')
  })
})
