import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { GET as history } from '@/app/api/faucet/history/route'
import { POST as admin } from '@/app/api/faucet/admin/route'
import { POST as ownership } from '@/app/api/faucet/ownership/route'
import { FAUCET_PUBLIC_DEFAULTS } from '@/lib/faucets/public-policy'

const m = vi.hoisted(() => ({
  applicant: vi.fn(), reader: vi.fn(), session: vi.fn(), isAdmin: vi.fn(), redis: vi.fn(), rate: vi.fn(),
  retain: vi.fn(), configure: vi.fn(), personalHistory: vi.fn(), admission: vi.fn(), captcha: vi.fn(), challenge: vi.fn(), admit: vi.fn(),
}))
vi.mock('@/lib/faucets/public-service', () => ({ authenticatedFaucetApplicant: m.applicant, publicFaucetReadService: m.reader }))
vi.mock('@/lib/auth/session', () => ({ getSession: m.session }))
vi.mock('@/lib/auth/admin', () => ({ isAdminWalletSession: m.isAdmin }))
vi.mock('@/lib/redis', () => ({ getRedis: m.redis }))
vi.mock('@/lib/ratelimit', () => ({ getClientIp: () => '192.0.2.1', rateLimit: m.rate }))
vi.mock('@/lib/faucets/github-identity', () => ({ faucetGithubOrigin: () => 'https://example.test' }))
vi.mock('@/lib/faucets/public-reservations', () => ({ publicFaucetReservations: () => ({ configure: m.configure }) }))
vi.mock('@/lib/faucets/public-admission', () => ({ retainPublicFaucetAdmission: m.retain }))
vi.mock('@/lib/faucets/turnstile', () => ({ verifyFaucetTurnstile: m.captcha }))
vi.mock('@/lib/faucets/claim-admission', () => ({ claimAdmission: m.admission }))
const wallet = '0x1111111111111111111111111111111111111111'
function post(route: string, body: unknown, origin = 'https://example.test') {
  return new Request(`https://example.test/api/faucet/${route}`, { method: 'POST', headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('SHIPYARD_FAUCET_IP_SECRET', 'synthetic-ip-secret-for-boundary-tests-only')
  m.applicant.mockResolvedValue({ accountDigest: `0x${'a'.repeat(64)}`, wallet, githubCreatedAt: 1 })
  m.session.mockResolvedValue({ verification: 'eoa', address: wallet })
  m.isAdmin.mockReturnValue(true)
  m.redis.mockReturnValue({})
  m.rate.mockResolvedValue({ allowed: true })
  m.personalHistory.mockResolvedValue({ pending: false, nextEligibleAt: 0, claims: [] })
  m.reader.mockReturnValue({ personalHistory: m.personalHistory })
  m.configure.mockResolvedValue(true)
  m.retain.mockResolvedValue(true)
  m.challenge.mockResolvedValue({ challenge: { requestId: 'synthetic-request-01' }, message: 'synthetic challenge' })
  m.captcha.mockResolvedValue(false)
  m.admission.mockImplementation((_policy, _redis, dependencies) => ({ challenge: m.challenge,
    admit: async (_context: unknown, input: { captchaToken: string }) => {
      m.admit(input)
      return await dependencies.captcha(input.captchaToken, { action: 'faucet-claim', hostname: 'example.test' }) ? 'admitted' : 'denied'
    } }))
})
afterEach(() => vi.unstubAllEnvs())

it.each([['admin', admin], ['ownership', ownership]] as const)('rejects foreign-origin %s before authentication', async (route, handler) => {
  expect((await handler(post(route, {}, 'https://attacker.test'))).status).toBe(403)
  expect(m.session).not.toHaveBeenCalled()
  expect(m.applicant).not.toHaveBeenCalled()
  expect(m.configure).not.toHaveBeenCalled()
})
it.each([null, { verification: 'eoa', address: wallet }, { admin: true }])('rejects missing, unprivileged and password-only admin sessions: %j', async session => {
  m.session.mockResolvedValue(session); m.isAdmin.mockReturnValue(false)
  expect((await admin(post('admin', { policy: FAUCET_PUBLIC_DEFAULTS, paused: true }))).status).toBe(403)
  expect(m.configure).not.toHaveBeenCalled()
})
it('rejects admin unpause and unexpected fields without modifying controls', async () => {
  for (const body of [{ policy: FAUCET_PUBLIC_DEFAULTS, paused: false }, { policy: FAUCET_PUBLIC_DEFAULTS, paused: true, signer: 'injected' }])
    expect((await admin(post('admin', body))).status).toBe(400)
  expect(m.configure).not.toHaveBeenCalled()
})
it('fails admin updates closed when storage is missing', async () => {
  m.redis.mockReturnValue(null)
  expect((await admin(post('admin', { policy: FAUCET_PUBLIC_DEFAULTS, paused: true }))).status).toBe(503)
  expect(m.configure).not.toHaveBeenCalled()
})
it('requires joint identity before reading private history', async () => {
  m.applicant.mockResolvedValue(null)
  expect((await history(new Request('https://example.test/api/faucet/history'))).status).toBe(401)
  expect(m.personalHistory).not.toHaveBeenCalled()
})
it('keeps history unavailable for unverified storage and durable rate-limit failures', async () => {
  m.reader.mockReturnValue(null)
  expect((await history(new Request('https://example.test/api/faucet/history'))).status).toBe(503)
  m.rate.mockResolvedValue({ allowed: false, unavailable: true })
  expect((await history(new Request('https://example.test/api/faucet/history'))).status).toBe(503)
  expect(m.personalHistory).not.toHaveBeenCalled()
})
it('requires identity and storage before issuing ownership challenges', async () => {
  m.applicant.mockResolvedValueOnce(null)
  expect((await ownership(post('ownership', { action: 'challenge', requestId: 'synthetic-request-01' }))).status).toBe(401)
  m.redis.mockReturnValue(null)
  expect((await ownership(post('ownership', { action: 'challenge', requestId: 'synthetic-request-01' }))).status).toBe(503)
  expect(m.challenge).not.toHaveBeenCalled()
})
it('rejects malformed ownership actions and unknown fields', async () => {
  for (const body of [{ action: 'payout' }, { action: 'challenge', requestId: 'synthetic-request-01', recipient: wallet }])
    expect((await ownership(post('ownership', body))).status).toBe(400)
  expect(m.challenge).not.toHaveBeenCalled()
})
it('propagates admission CAPTCHA rejection without reporting ownership or permitting payout', async () => {
  const response = await ownership(post('ownership', { action: 'verify', challenge: { requestId: 'synthetic-request-01' }, signature: '0x00', captchaToken: 'synthetic-invalid' }))
  expect(response.status).toBe(403)
  expect(m.captcha).toHaveBeenCalledWith('synthetic-invalid', { action: 'faucet-claim', hostname: 'example.test' })
  expect(await response.json()).not.toHaveProperty('ownershipVerified')
  expect(m.configure).not.toHaveBeenCalled()
})
it('marks successful ownership verification as non-executable', async () => {
  m.captcha.mockResolvedValue(true)
  const response = await ownership(post('ownership', { action: 'verify', challenge: { requestId: 'synthetic-request-01' }, signature: '0x00', captchaToken: 'synthetic-valid' }))
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({ ownershipVerified: true, payoutEnabled: false })
  expect(response.headers.get('cache-control')).toBe('no-store')
})

it('does not report verified ownership when durable admission retention fails', async () => {
  m.captcha.mockResolvedValue(true)
  m.retain.mockResolvedValue(false)
  const response = await ownership(post('ownership', { action: 'verify', challenge: { requestId: 'synthetic-request-01' }, signature: '0x00', captchaToken: 'synthetic-valid' }))
  expect(response.status).toBe(503)
  expect(await response.json()).not.toHaveProperty('ownershipVerified')
  expect(m.configure).not.toHaveBeenCalled()
})

it.each([['admin', admin], ['ownership', ownership]] as const)('enforces %s media before authentication independently of the shared JSON reader', async (route, handler) => {
  for (const media of [null, 'text/plain', 'application/problem+json', 'application/json; charset=iso-8859-1', 'application/json; charset=utf-8; extra=value']) {
    const request = post(route, {})
    if (media === null) request.headers.delete('content-type')
    else request.headers.set('content-type', media)
    const response = await handler(request)
    expect(response.status).toBe(415)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('set-cookie')).toBeNull()
  }
  expect(m.session).not.toHaveBeenCalled()
  expect(m.applicant).not.toHaveBeenCalled()
  expect(m.rate).not.toHaveBeenCalled()
  expect(m.redis).not.toHaveBeenCalled()
  expect(m.admission).not.toHaveBeenCalled()
  expect(m.configure).not.toHaveBeenCalled()
})
it.each(['application/json', 'Application/JSON; charset=UTF-8', ' application/json ; charset = utf-8 '])('accepts supported media %s without changing ownership and paused admin policy behavior', async media => {
  const own = post('ownership', { action: 'challenge', requestId: 'synthetic-request-01' })
  own.headers.set('content-type', media)
  expect((await ownership(own)).status).toBe(200)
  const update = post('admin', { policy: FAUCET_PUBLIC_DEFAULTS, paused: true })
  update.headers.set('content-type', media)
  expect((await admin(update)).status).toBe(200)
  expect(m.configure).toHaveBeenCalledTimes(1)
})
