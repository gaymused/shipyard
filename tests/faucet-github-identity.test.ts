import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { beginFaucetGithubSignIn, completeFaucetGithubSignIn, readFaucetGithubSession, revokeFaucetGithubSession } from '@/lib/faucets/github-identity'

const { getRedis, values } = vi.hoisted(() => ({ getRedis: vi.fn(), values: new Map<string, unknown>() }))
vi.mock('@/lib/redis', () => ({ getRedis }))
beforeEach(() => {
  values.clear()
  vi.stubEnv('SHIPYARD_FAUCET_ORIGIN', 'https://example.test')
  vi.stubEnv('SHIPYARD_FAUCET_GITHUB_CLIENT_ID', 'fixture')
  vi.stubEnv('SHIPYARD_FAUCET_GITHUB_CLIENT_SECRET', 'synthetic-client-secret')
  vi.stubEnv('SHIPYARD_FAUCET_AUTH_SECRET', 'fixture-dedicated-secret-material-32-bytes')
  getRedis.mockReturnValue({
    set: async (key: string, value: unknown) => { if (values.has(key)) return null; values.set(key, value); return 'OK' },
    get: async (key: string) => values.get(key) ?? null,
    del: async (key: string) => values.delete(key),
    eval: async (_script: string, keys: string[]) => { const value = values.get(keys[0]) ?? null; values.delete(keys[0]); return value },
  })
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

it('uses immutable GitHub identity, isolates sessions and rejects OAuth replay', async () => {
  const fetcher = vi.fn(async (url: string) => Response.json(url.includes('access_token') ?
    { access_token: 'synthetic-token', token_type: 'bearer' } : { id: 12345, type: 'User', login: 'mutable-name', created_at: '2020-01-01T00:00:00Z' }))
  vi.stubGlobal('fetch', fetcher)
  const started = await beginFaucetGithubSignIn(), url = new URL(started.url)
  expect(url.origin).toBe('https://github.com')
  expect(url.searchParams.has('scope')).toBe(false)
  const token = await completeFaucetGithubSignIn('fixture-code', url.searchParams.get('state')!, started.browser)
  expect(await readFaucetGithubSession(token)).toMatchObject({ accountDigest: expect.stringMatching(/^0x[0-9a-f]{64}$/) })
  expect(JSON.stringify(await readFaucetGithubSession(token))).not.toContain('mutable-name')
  await expect(completeFaucetGithubSignIn('fixture-code', url.searchParams.get('state')!, started.browser)).rejects.toThrow()
  expect(fetcher).toHaveBeenCalledTimes(2)
  await revokeFaucetGithubSession(token)
  expect(await readFaucetGithubSession(token)).toBeNull()
})

it('denies wrong browser binding and missing durable storage before provider access', async () => {
  const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher)
  const started = await beginFaucetGithubSignIn()
  await expect(completeFaucetGithubSignIn('code', new URL(started.url).searchParams.get('state')!, 'a'.repeat(64))).rejects.toThrow()
  expect(fetcher).not.toHaveBeenCalled()
  getRedis.mockReturnValue(null)
  await expect(beginFaucetGithubSignIn()).rejects.toThrow('Durable')
})

it.each([{ id: '12345', type: 'User', created_at: '2020-01-01T00:00:00Z' },
  { id: 12345, type: 'Organization', created_at: '2020-01-01T00:00:00Z' },
  { id: 12345, type: 'User', created_at: new Date().toISOString() }])('rejects unqualified provider identities', async user => {
  vi.stubGlobal('fetch', async (url: string) => Response.json(url.includes('access_token') ? { access_token: 'synthetic-token', token_type: 'bearer' } : user))
  const started = await beginFaucetGithubSignIn()
  await expect(completeFaucetGithubSignIn('code', new URL(started.url).searchParams.get('state')!, started.browser)).rejects.toThrow('not eligible')
})
