import { AsyncLocalStorage } from 'node:async_hooks'
import { isIP } from 'node:net'

const clientIp = new AsyncLocalStorage<string>()

export function withWorkerIngress<T>(request: Request, handle: () => T): T {
  const { cf } = request as Request & { cf?: { colo?: string } }
  const ip = request.headers.get('cf-connecting-ip')?.trim() ?? ''
  const trusted = Boolean(cf?.colo && !request.headers.has('cf-worker') && isIP(ip))
  return clientIp.run(trusted ? ip : 'unknown', handle)
}

export function ingressClientIp(): string {
  return clientIp.getStore() ?? 'unknown'
}
