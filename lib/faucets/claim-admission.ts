import 'server-only'
import { isAddress, keccak256, toHex, verifyMessage, type Hex } from 'viem'
import type { ClaimRedis } from './managed-claims'

/** Disabled integration seam. No API, ledger activation, key access or payment. */
export interface ClaimAdmissionPolicy {
  faucet: string
  chainId: number
  genesisHash: Hex
  origin: string
  accountDailyLimit: number
  ipDailyLimit: number
  accountDailyChallengeLimit: number
  ipDailyChallengeLimit: number
}
export interface AuthenticatedClaimContext {
  /** Server-keyed identity digest derived by trusted session middleware, never request JSON. */
  accountDigest: Hex
  wallet: Hex
  /** Trusted proxy-normalized, server-keyed digest, never a client header. */
  ipDigest: Hex
}
export interface ClaimChallenge {
  nonce: string
  requestId: string
  wallet: Hex
  accountDigest: Hex
  ipDigest: Hex
  policyDigest: Hex
  issuedAt: number
  expiresAt: number
}
// Issuance and admission share the disabled-by-default ledger, with separate UTC
// day counters. Only the challenge expires. Provisioning and eventual archival
// must preserve retained counters and stop issuance when capacity is exhausted.
const CLAIM_QUOTA_SCRIPT = `
local raw = redis.call('GET', KEYS[2])
if not raw or string.len(raw) > 2097152 then return 'denied' end
local ledger = cjson.decode(raw)
if ledger.enabled ~= true or ledger.policy ~= ARGV[6] or type(ledger.counts) ~= 'table' then return 'denied' end
local total = 0
for key, value in pairs(ledger.counts) do
 total = total + 1
 if total > 8192 or type(key) ~= 'string' or string.len(key) > 100 or type(value) ~= 'number' or value < 0 or value > 4096 or value % 1 ~= 0 then return 'denied' end
end
local account = ledger.counts[ARGV[4]] or 0
local ip = ledger.counts[ARGV[5]] or 0
if account >= tonumber(ARGV[2]) or ip >= tonumber(ARGV[3]) then return 'limited' end
local newKeys = (ledger.counts[ARGV[4]] == nil and 1 or 0) + (ledger.counts[ARGV[5]] == nil and 1 or 0)
if total + newKeys > 8192 then return 'limited' end
ledger.counts[ARGV[4]] = account + 1
ledger.counts[ARGV[5]] = ip + 1
redis.call('SET', KEYS[2], cjson.encode(ledger))
`
export const CLAIM_ISSUANCE_SCRIPT = `
if redis.call('EXISTS', KEYS[1]) ~= 0 then return 'denied' end
${CLAIM_QUOTA_SCRIPT}
return redis.call('SET', KEYS[1], ARGV[1], 'PX', 300000, 'NX') or 'denied'
`
export const CLAIM_ADMISSION_SCRIPT = `
local stored = redis.call('GET', KEYS[1])
if not stored or stored ~= ARGV[1] then return 'denied' end
${CLAIM_QUOTA_SCRIPT}
redis.call('DEL', KEYS[1])
return 'admitted'
`
const digest = (value: unknown) => keccak256(toHex(JSON.stringify(value)))
const hash = (value: unknown): value is Hex => typeof value === 'string' && /^0x[0-9a-f]{64}$/.test(value)
function context(value: AuthenticatedClaimContext) {
  if (!value || !hash(value.accountDigest) ||
    !isAddress(value.wallet) || /^0x0{40}$/i.test(value.wallet) || !hash(value.ipDigest)) throw new Error('Invalid admission context.')
}
export function claimAdmission(policy: ClaimAdmissionPolicy, redis: ClaimRedis, dependencies: {
  captcha: (token: string, expected: { action: 'faucet-claim'; hostname: string }) => Promise<boolean>
  /** Trusted deployment gate. Missing allocation or paused service returns false. */
  enabled: () => Promise<boolean>
  now?: () => number
}) {
  const p = structuredClone(policy)
  if (!/^[a-z0-9-]{1,64}$/.test(p.faucet) || ![4221, 61999, 61997, 11155111, 84532, 421614, 97].includes(p.chainId) ||
    !hash(p.genesisHash) || /^0x0+$/.test(p.genesisHash) ||
    ![p.accountDailyLimit, p.ipDailyLimit, p.accountDailyChallengeLimit, p.ipDailyChallengeLimit]
      .every(value => Number.isSafeInteger(value) && value >= 1 && value <= 4096)) throw new Error('Invalid admission policy.')
  const origin = new URL(p.origin)
  if (origin.protocol !== 'https:' || origin.origin !== p.origin || origin.username || origin.password) throw new Error('Invalid claim origin.')
  const policyDigest = digest(p), prefix = `shipyard:faucet-admission:v1:${policyDigest}`
  const now = dependencies.now ?? Date.now
  const message = (challenge: ClaimChallenge) => `Shipyard faucet ownership\nOrigin: ${p.origin}\nChain: ${p.chainId}\nGenesis: ${p.genesisHash}\nChallenge: ${JSON.stringify(challenge)}`
  return {
    /** Offline provisioning only. Never initialize or expire the ledger automatically. */
    initialLedger: () => JSON.stringify({ enabled: false, policy: policyDigest, counts: {} }),
    async challenge(identity: AuthenticatedClaimContext, requestId: string) {
      context(identity)
      if (!/^[a-zA-Z0-9_-]{16,128}$/.test(requestId) || await dependencies.enabled() !== true) throw new Error('Claims unavailable.')
      const time = now()
      if (!Number.isSafeInteger(time) || time < 0 || !Number.isSafeInteger(time + 300000)) throw new Error('Invalid clock.')
      const challenge: ClaimChallenge = { nonce: crypto.randomUUID(), requestId, wallet: identity.wallet.toLowerCase() as Hex,
        accountDigest: identity.accountDigest, ipDigest: identity.ipDigest, policyDigest, issuedAt: time, expiresAt: time + 300000 }
      const day = Math.floor(time / 86400000)
      const stored = await redis.eval(CLAIM_ISSUANCE_SCRIPT, [`${prefix}:challenge:${challenge.nonce}`, `${prefix}:ledger`],
        [JSON.stringify(challenge), String(p.accountDailyChallengeLimit), String(p.ipDailyChallengeLimit),
          `issue-account:${challenge.accountDigest}:${day}`, `issue-ip:${challenge.ipDigest}:${day}`, policyDigest])
      if (stored !== 'OK') throw new Error('Challenge storage unavailable.')
      return { challenge, message: message(challenge) }
    },
    async admit(identity: AuthenticatedClaimContext, input: { challenge: ClaimChallenge; signature: Hex; captchaToken: string }): Promise<'admitted' | 'limited' | 'denied'> {
      try {
        context(identity)
        const c = structuredClone(input.challenge), time = now()
        if (!Number.isSafeInteger(time) || !Number.isSafeInteger(c.issuedAt) || !Number.isSafeInteger(c.expiresAt) ||
          c.issuedAt < 0 || time < c.issuedAt || time >= c.expiresAt || c.expiresAt - c.issuedAt !== 300000 ||
          !/^[0-9a-f-]{36}$/.test(c.nonce) || !/^[a-zA-Z0-9_-]{16,128}$/.test(c.requestId) ||
          c.wallet !== identity.wallet.toLowerCase() || c.accountDigest !== identity.accountDigest || c.ipDigest !== identity.ipDigest ||
          c.policyDigest !== policyDigest || typeof input.captchaToken !== 'string' || input.captchaToken.length < 1 || input.captchaToken.length > 4096 ||
          typeof input.signature !== 'string' || !/^0x[0-9a-fA-F]{130}$/.test(input.signature) || await dependencies.enabled() !== true) return 'denied'
        // EOA-only offline verification; smart wallets need a separately qualified chain-scoped verifier.
        if (!await verifyMessage({ address: c.wallet, message: message(c), signature: input.signature }) ||
          await dependencies.captcha(input.captchaToken, { action: 'faucet-claim', hostname: origin.hostname }) !== true || await dependencies.enabled() !== true) return 'denied'
        const freshTime = now()
        if (!Number.isSafeInteger(freshTime) || freshTime < time || freshTime >= c.expiresAt) return 'denied'
        const day = Math.floor(freshTime / 86400000)
        const result = await redis.eval(CLAIM_ADMISSION_SCRIPT, [`${prefix}:challenge:${c.nonce}`, `${prefix}:ledger`],
          [JSON.stringify(c), String(p.accountDailyLimit), String(p.ipDailyLimit), `account:${c.accountDigest}:${day}`, `ip:${c.ipDigest}:${day}`, policyDigest])
        return result === 'admitted' || result === 'limited' ? result : 'denied'
      } catch { return 'denied' }
    }
  }
}
