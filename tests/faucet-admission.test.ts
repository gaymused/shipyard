import { describe, expect, it, vi } from 'vitest'
import { privateKeyToAccount } from 'viem/accounts'
import { claimAdmission, CLAIM_ADMISSION_SCRIPT, type AuthenticatedClaimContext, type ClaimChallenge } from '@/lib/faucets/claim-admission'

// Public deterministic fixture only. No RPC, key storage, transaction or funded account.
const wallet = privateKeyToAccount(`0x${'11'.repeat(32)}`)
const identity: AuthenticatedClaimContext = { accountDigest: `0x${'66'.repeat(32)}`, wallet: wallet.address, ipDigest: `0x${'22'.repeat(32)}` }
const policy = { faucet: 'fixture', chainId: 4221, genesisHash: `0x${'33'.repeat(32)}` as const, origin: 'https://fixture.invalid', accountDailyLimit: 1, ipDailyLimit: 2 }
function fixture() {
  let time = 1000000, enabled = true
  const records = new Map<string, string>(), counts = new Map<string, number>()
  const evalScript = vi.fn(async (script: string, keys: string[], args: string[]) => {
    if (script !== CLAIM_ADMISSION_SCRIPT) { records.set(keys[0], args[0]); return 'OK' }
    if (records.get(keys[0]) !== args[0]) return 'denied'
    if ((counts.get(args[3]) ?? 0) >= Number(args[1]) || (counts.get(args[4]) ?? 0) >= Number(args[2])) return 'limited'
    records.delete(keys[0]); counts.set(args[3], (counts.get(args[3]) ?? 0) + 1); counts.set(args[4], (counts.get(args[4]) ?? 0) + 1)
    return 'admitted'
  })
  const captcha = vi.fn(async () => true)
  const service = claimAdmission(policy, { eval: evalScript }, { captcha, enabled: async () => enabled, now: () => time })
  const input = async (challenge?: ClaimChallenge) => {
    const issued = await service.challenge(identity, 'fixture-request-0001')
    return { challenge: challenge ?? issued.challenge, signature: await wallet.signMessage({ message: issued.message }), captchaToken: 'fixture' }
  }
  return { service, input, captcha, evalScript, setTime: (value: number) => { time = value }, pause: () => { enabled = false } }
}
describe('disabled managed faucet admission integration seam', () => {
  it('binds exact ownership and consumes a nonce once without reserving or paying', async () => {
    const f = fixture(), input = await f.input()
    expect(await f.service.admit(identity, input)).toBe('admitted')
    expect(await f.service.admit(identity, input)).toBe('denied')
  })
  it('limits the authenticated account across fresh ownership challenges', async () => {
    const f = fixture()
    expect(await f.service.admit(identity, await f.input())).toBe('admitted')
    expect(await f.service.admit(identity, await f.input())).toBe('limited')
  })
  it('rejects changed identity, IP and policy bindings', async () => {
    const f = fixture(), input = await f.input()
    expect(await f.service.admit({ ...identity, accountDigest: `0x${'77'.repeat(32)}` }, input)).toBe('denied')
    expect(await f.service.admit({ ...identity, ipDigest: `0x${'44'.repeat(32)}` }, input)).toBe('denied')
    expect(await f.service.admit(identity, { ...input, challenge: { ...input.challenge, policyDigest: `0x${'55'.repeat(32)}` } })).toBe('denied')
  })
  it('rejects expiry, clock rollback and forged ownership', async () => {
    const f = fixture(), input = await f.input()
    expect(await f.service.admit(identity, { ...input, signature: `0x${'00'.repeat(65)}` })).toBe('denied')
    f.setTime(999999); expect(await f.service.admit(identity, input)).toBe('denied')
    f.setTime(input.challenge.expiresAt); expect(await f.service.admit(identity, input)).toBe('denied')
  })
  it('denies CAPTCHA rejection and verifier failures', async () => {
    const f = fixture(), input = await f.input()
    f.captcha.mockResolvedValueOnce(false)
    expect(await f.service.admit(identity, input)).toBe('denied')
    f.captcha.mockRejectedValueOnce(new Error('fixture outage'))
    expect(await f.service.admit(identity, input)).toBe('denied')
    f.captcha.mockResolvedValueOnce('false' as unknown as boolean)
    expect(await f.service.admit(identity, input)).toBe('denied')
  })
  it('rechecks expiry and clock regression after asynchronous verification', async () => {
    const f = fixture(), input = await f.input()
    f.captcha.mockImplementationOnce(async () => { f.setTime(input.challenge.expiresAt); return true })
    expect(await f.service.admit(identity, input)).toBe('denied')
    f.setTime(input.challenge.issuedAt)
    f.captcha.mockImplementationOnce(async () => { f.setTime(input.challenge.issuedAt - 1); return true })
    expect(await f.service.admit(identity, input)).toBe('denied')
  })
  it('denies paused claims, including pause while CAPTCHA is checked', async () => {
    const f = fixture(), input = await f.input()
    f.captcha.mockImplementationOnce(async () => { f.pause(); return true })
    expect(await f.service.admit(identity, input)).toBe('denied')
    await expect(f.service.challenge(identity, 'fixture-request-0002')).rejects.toThrow('unavailable')
  })
  it('denies ambiguous storage results without automatic retry', async () => {
    const f = fixture(), input = await f.input()
    f.evalScript.mockRejectedValueOnce(new Error('unknown commit'))
    expect(await f.service.admit(identity, input)).toBe('denied')
    expect(f.evalScript).toHaveBeenCalledTimes(2)
  })
  it('rejects Mainnet and untrusted origins at construction', () => {
    expect(() => claimAdmission({ ...policy, chainId: 42424242 }, { eval: vi.fn() }, { captcha: vi.fn(), enabled: vi.fn() })).toThrow()
    expect(() => claimAdmission({ ...policy, origin: 'http://fixture.invalid' }, { eval: vi.fn() }, { captcha: vi.fn(), enabled: vi.fn() })).toThrow()
  })
})
