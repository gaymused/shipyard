import { describe, expect, it } from 'vitest'
import { requestOrigin } from '@/lib/server/origin'

const request = (url: string, headers: Record<string, string> = {}) => ({
  url,
  headers: new Headers(headers)
})

describe('Next loopback origin normalization', () => {
  it.each([
    ['localhost:3015', '127.0.0.1:3015'],
    ['localhost:3015', '[::1]:3015'],
    ['127.0.0.1:3015', 'localhost:3015'],
  ])('compares Origin with the browser authority when %s represents %s', (bound, host) => {
    expect(requestOrigin(request(`http://${bound}/api`, {
      host,
      origin: 'http://outside.example',
      'x-forwarded-host': 'outside.example'
    }))).toBe(`http://${host}`)
  })

  it.each(['outside.example:3015', '127.0.0.1:3016', '0.0.0.0:3015'])('does not rewrite a loopback authority to %s', host => {
    expect(requestOrigin(request('http://localhost:3015/api', { host }))).toBe('http://localhost:3015')
  })
})

describe('request origin on a server bound to all interfaces', () => {
  it('uses the browser destination host for local and LAN previews', () => {
    for (const host of ['localhost:3013', '127.0.0.1:3013', '172.20.10.2:3013', '[::1]:3013'])
      expect(requestOrigin(request('http://0.0.0.0:3013/api', { host }))).toBe(`http://${host}`)
    expect(requestOrigin(request('http://[::]:3013/api', { host: 'localhost:3013' }))).toBe(
      'http://localhost:3013'
    )
  })

  it('does not accept Origin or forwarded authority as the application origin', () => {
    expect(
      requestOrigin(
        request('http://0.0.0.0:3013/api', {
          host: 'localhost:3013',
          origin: 'https://outside.example',
          'x-forwarded-host': 'outside.example',
          'x-forwarded-proto': 'https'
        })
      )
    ).toBe('http://localhost:3013')
    expect(
      requestOrigin(request('https://genshipyard.com/api', { host: 'outside.example' }))
    ).toBe('https://genshipyard.com')
  })

  it('rejects malformed host authorities and preserves the original safe comparison', () => {
    for (const host of ['', 'name@outside.example', 'outside.example/path', 'outside.example?x',
      'outside.example#fragment', 'outside.example:invalid', 'outside.example\\path'])
      expect(requestOrigin(request('http://0.0.0.0:3013/api', { host }))).toBe(
        'http://0.0.0.0:3013'
      )
  })
})
