import { describe, it, expect } from 'vitest'
import { getClientIp } from '@/lib/ratelimit'
import { withWorkerIngress } from '@/lib/server/ingress'

function request(ip: string, cf?: { colo: string }, worker?: string) {
  return Object.assign(new Request('https://genshipyard.com/', {
    headers: {
      'cf-connecting-ip': ip,
      'x-real-ip': '198.51.100.2',
      'x-forwarded-for': '198.51.100.3',
      ...(worker === undefined ? {} : { 'cf-worker': worker })
    }
  }), { cf })
}

describe('rate-limit ingress identity', () => {
  it('uses one quota for direct requests regardless of forwarding headers', () => {
    expect(getClientIp(request('203.0.113.7'))).toBe('unknown')
    expect(getClientIp(request('203.0.113.8', { colo: 'LOS' }))).toBe('unknown')
  })

  it('uses the platform IP only during the trusted Worker invocation', () => {
    const inbound = request('203.0.113.8', { colo: 'LOS' })
    expect(withWorkerIngress(inbound, () => getClientIp(new Request(inbound.url)))).toBe('203.0.113.8')
    expect(getClientIp(inbound)).toBe('unknown')
  })

  it.each([
    { name: 'missing metadata', ip: '203.0.113.8' },
    { name: 'Worker subrequest', ip: '203.0.113.8', cf: { colo: 'LOS' }, worker: 'example.com' },
    { name: 'malformed IP', ip: '203.0.113.8, 203.0.113.9', cf: { colo: 'LOS' } },
  ])('uses the shared quota for $name', ({ ip, cf, worker }) => {
    const inbound = request(ip, cf, worker)
    expect(withWorkerIngress(inbound, () => getClientIp(inbound))).toBe('unknown')
  })

  it('isolates overlapping Worker requests across asynchronous work', async () => {
    const first = request('203.0.113.8', { colo: 'LOS' })
    const second = request('2001:db8::1', { colo: 'LOS' })
    const inspect = async (inbound: Request) => {
      await Promise.resolve()
      return getClientIp(inbound)
    }
    await expect(Promise.all([
      withWorkerIngress(first, () => inspect(first)),
      withWorkerIngress(second, () => inspect(second))
    ])).resolves.toEqual(['203.0.113.8', '2001:db8::1'])
    expect(getClientIp(first)).toBe('unknown')
  })
})
