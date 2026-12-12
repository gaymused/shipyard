import { describe, expect, it } from 'vitest'
import { readJsonBody } from '@/lib/server/http'

describe('bounded request bodies', () => {
  it('bounds streamed bodies without a content length', async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"value":"' + 'x'.repeat(100) + '"}'))
        controller.close()
      },
    })
    const request = new Request('https://example.test', {
      method: 'POST',
      body,
      duplex: 'half',
    } as RequestInit)
    await expect(readJsonBody(request, 32)).rejects.toMatchObject({ status: 413 })
  })
  it.each(['null', '[]', '"text"', '{invalid'])(
    'rejects a non-object or malformed body: %s',
    async (body) => {
      await expect(
        readJsonBody(new Request('https://example.test', { method: 'POST', body }))
      ).rejects.toMatchObject({ status: 400 })
    }
  )
  it('accepts a bounded object and rejects an oversized declared length', async () => {
    expect(
      await readJsonBody(
        new Request('https://example.test', { method: 'POST', body: '{"value":42}' })
      )
    ).toEqual({ value: 42 })
    await expect(
      readJsonBody(
        new Request('https://example.test', {
          method: 'POST',
          headers: { 'content-length': '10000' },
          body: '{}',
        }),
        32
      )
    ).rejects.toMatchObject({ status: 413 })
  })
})
