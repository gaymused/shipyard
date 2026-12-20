import 'server-only'
import { sha256, toHex } from 'viem'
import { FAUCET_PUBLIC_DEFAULTS } from './public-policy'
import type { VerifiedFaucetApplicant } from './public-reservations'

interface AdmissionStore {
  get(key: string): Promise<unknown>
  set(key: string, value: string, options: { nx: true; ex: number }): Promise<unknown>
  eval(script: string, keys: string[], args: string[]): Promise<unknown>
}
const validId = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{16,128}$/.test(value)
const validIdentity = (value: VerifiedFaucetApplicant) => /^0x[0-9a-f]{64}$/.test(value.accountDigest) && /^0x[0-9a-fA-F]{40}$/.test(value.wallet)
const key = (requestId: string) => `shipyard:faucet:verified-ownership:v1:${sha256(toHex(requestId))}`
/** Called only after the server independently verifies the fresh wallet challenge and CAPTCHA. */
export async function retainPublicFaucetAdmission(store: AdmissionStore, requestId: string, identity: VerifiedFaucetApplicant, origin: string, now = Date.now()) {
  if (!validId(requestId) || !validIdentity(identity) || !Number.isSafeInteger(now) || !Number.isSafeInteger(now + 300000) || now < 0 || new URL(origin).origin !== origin || !origin.startsWith('https://')) return false
  const record = JSON.stringify({ requestId, accountDigest: identity.accountDigest, wallet: identity.wallet.toLowerCase(), origin,
    chainId: FAUCET_PUBLIC_DEFAULTS.chainId, genesisHash: FAUCET_PUBLIC_DEFAULTS.genesisHash, issuedAt: now, expiresAt: now + 300000 })
  return await store.set(key(requestId), record, { nx: true, ex: 300 }) === 'OK'
}
/** Consume once before reserving. Storage uncertainty never retries admission or authorizes signing. */
export async function consumePublicFaucetAdmission(store: AdmissionStore, requestId: string, identity: VerifiedFaucetApplicant, origin: string, now = Date.now()) {
  try {
    if (!validId(requestId) || !validIdentity(identity) || !Number.isSafeInteger(now) || now < 0) return false
    const raw = await store.get(key(requestId))
    if (typeof raw !== 'string' || raw.length > 2048) return false
    const record = JSON.parse(raw)
    if (record.requestId !== requestId || record.accountDigest !== identity.accountDigest || record.wallet !== identity.wallet.toLowerCase() || record.origin !== origin ||
      record.chainId !== FAUCET_PUBLIC_DEFAULTS.chainId || record.genesisHash !== FAUCET_PUBLIC_DEFAULTS.genesisHash ||
      !Number.isSafeInteger(record.issuedAt) || record.issuedAt > now || record.expiresAt !== record.issuedAt + 300000 || now >= record.expiresAt) return false
    return await store.eval("local value=redis.call('GET',KEYS[1]); if value ~= ARGV[1] then return 'denied' end; redis.call('DEL',KEYS[1]); return 'consumed'", [key(requestId)], [raw]) === 'consumed'
  } catch { return false }
}
