import { NextRequest } from 'next/server'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { POST } from '@/app/api/admin/logout/route'

describe('legacy admin logout HTTP boundary', () => {
  it('exposes a required Request to the framework validator', () => {
    expectTypeOf<Parameters<typeof POST>[0]>().toEqualTypeOf<Request>()
  })

  it.each([undefined, 'https://example.com', 'null'])('rejects Origin %s without changing cookies', async (origin) => {
    const response = await POST(new NextRequest('https://genshipyard.com/api/admin/logout', {
      method: 'POST', headers: origin === undefined ? {} : { origin }
    }))
    expect(response.status).toBe(403)
    expect(response.headers.get('set-cookie')).toBeNull()
    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('allows same-origin logout and marks the response non-cacheable', async () => {
    const response = await POST(new NextRequest('https://genshipyard.com/api/admin/logout', {
      method: 'POST', headers: { origin: 'https://genshipyard.com' }
    }))
    expect(response.status).toBe(200)
    expect(response.headers.get('set-cookie')).toBeTruthy()
    expect(response.headers.get('cache-control')).toBe('no-store')
  })
})
