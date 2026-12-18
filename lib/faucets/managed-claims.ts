import 'server-only'
import { isAddress, keccak256, toHex } from 'viem'

/** Groundwork only: no runtime binding, endpoint, signer or provisioned ledger. */
export interface ManagedFaucetPolicy {
  id: string
  version: string
  chainId: number
  genesisHash: string
  treasuryAddress: string
  amountBaseUnits: string
  dailyCapBaseUnits: string
}
export interface ClaimRedis { eval(script: string, keys: string[], args: string[]): Promise<unknown> }
export interface ClaimIdentity { requestId: string; recipient: string }
export type ClaimResult = { status: 'reserved'; reservation: string } | {
  status: 'duplicate' | 'conflict' | 'busy' | 'limited' | 'cooldown' | 'disabled' | 'capacity' | 'unknown'
}
export interface ReconciledClaim {
  requestDigest: string
  reservation: string
  recipient: string
  sender: string
  chainId: number
  genesisHash: string
  amountBaseUnits: string
  transactionHash: string
  finalized: boolean
  outcome: 'confirmed' | 'failed'
}

// One persistent pre-provisioned JSON ledger, never SET when absent. Do not add
// TTL/automatic initialization: eviction or loss must disable the service.
// Counters are bounded claims, not imprecise Lua token quantities. Fixed amount
// and daily cap are bound into a policy digest before any integer conversion.
export const MANAGED_CLAIM_SCRIPT = `
  local raw = redis.call('GET', KEYS[1])
  if not raw then return 'disabled' end
  if string.len(raw) > 2097152 then return 'disabled' end
  local ledger = cjson.decode(raw)
  if ledger.policy ~= ARGV[1] then return 'disabled' end
  if type(ledger.count) ~= 'number' or ledger.count < 0 or ledger.count > 4096 or ledger.count % 1 ~= 0 then return 'disabled' end
  if type(ledger.days) ~= 'table' or type(ledger.claims) ~= 'table' then return 'disabled' end
  local claim = ledger.claims[ARGV[3]]
  local count, uncertain, active, maximum = 0, 0, false, 0
  local derivedDays, transactions, tokens = {}, {}, {}
  for id, previous in pairs(ledger.claims) do
    count = count + 1
    if count > 4096 or type(previous) ~= 'table' or type(previous.time) ~= 'number' or previous.time < 0 or previous.time > 9999999999999 or previous.time % 1 ~= 0 then return 'disabled' end
    if type(id) ~= 'string' or string.len(id) ~= 66 or string.sub(id, 1, 2) ~= '0x' or string.find(string.sub(id, 3), '[^0-9a-f]') or string.match(id, '^0x0+$') then return 'disabled' end
    local recipient, token = previous.recipient, previous.token
    if type(recipient) ~= 'string' or string.len(recipient) ~= 42 or string.sub(recipient, 1, 2) ~= '0x' or
      string.find(string.sub(recipient, 3), '[^0-9a-f]') or string.match(recipient, '^0x0+$') then return 'disabled' end
    if type(token) ~= 'string' or string.len(token) ~= 36 or string.find(token, '[^0-9a-f-]') or
      string.sub(token, 9, 9) ~= '-' or string.sub(token, 14, 14) ~= '-' or string.sub(token, 19, 19) ~= '-' or
      string.sub(token, 24, 24) ~= '-' or tokens[token] then return 'disabled' end
    local compact = string.gsub(token, '-', '')
    if string.len(compact) ~= 32 or string.find(compact, '[^0-9a-f]') then return 'disabled' end
    tokens[token] = true
    maximum = math.max(maximum, previous.time)
    local day = tostring(math.floor(previous.time / 86400000))
    derivedDays[day] = (derivedDays[day] or 0) + 1
    if derivedDays[day] > tonumber(ARGV[5]) then return 'disabled' end
    if previous.status == 'uncertain' then
      uncertain = uncertain + 1
      active = id
      if previous.transactionHash ~= nil then return 'disabled' end
    elseif previous.status == 'confirmed' or previous.status == 'failed' then
      local tx = previous.transactionHash
      if type(tx) ~= 'string' or string.len(tx) ~= 66 or string.sub(tx, 1, 2) ~= '0x' or
        string.find(string.sub(tx, 3), '[^0-9a-f]') or string.match(tx, '^0x0+$') or transactions[tx] then return 'disabled' end
      transactions[tx] = true
    else return 'disabled' end
  end
  if count ~= ledger.count or uncertain > 1 or ledger.active ~= active or
    (count > 0 and ledger.lastTime ~= maximum) or (count == 0 and ledger.lastTime ~= nil) then return 'disabled' end
  for day, used in pairs(ledger.days) do if used ~= derivedDays[day] then return 'disabled' end end
  for day, used in pairs(derivedDays) do if ledger.days[day] ~= used then return 'disabled' end end
  if ARGV[2] == 'reserve' then
    if ledger.enabled ~= true then return 'disabled' end
    local now = tonumber(ARGV[10])
    if not now or now < 0 or now > 9999999999999 or now % 1 ~= 0 then return 'disabled' end
    if ledger.count > 0 and (type(ledger.lastTime) ~= 'number' or ledger.lastTime < 0 or ledger.lastTime % 1 ~= 0 or ledger.lastTime > now) then return 'disabled' end
    for id, previous in pairs(ledger.claims) do
      if not claim and previous.recipient == ARGV[7] and now - previous.time < 604800000 then return 'cooldown' end
    end
    if claim then
      if claim.recipient ~= ARGV[7] then return 'conflict' end
      return 'duplicate'
    end
    if ledger.active ~= false then return 'busy' end
    if ledger.count >= 4096 then return 'capacity' end
    local used = ledger.days[ARGV[4]] or 0
    if type(used) ~= 'number' or used < 0 or used % 1 ~= 0 then return 'disabled' end
    if used >= tonumber(ARGV[5]) then return 'limited' end
    ledger.days[ARGV[4]] = used + 1
    ledger.lastTime = now
    ledger.count = ledger.count + 1
    ledger.claims[ARGV[3]] = {token=ARGV[6], recipient=ARGV[7], status='uncertain', time=now}
    ledger.active = ARGV[3]
  elseif ARGV[2] == 'reconcile' then
    if not claim or claim.token ~= ARGV[6] or claim.recipient ~= ARGV[7] then return 'disabled' end
    if claim.status ~= 'uncertain' then return 'duplicate' end
    if ledger.active ~= ARGV[3] then return 'disabled' end
    if transactions[ARGV[9]] then return 'conflict' end
    claim.status = ARGV[8]
    claim.transactionHash = ARGV[9]
    ledger.active = false
  else return 'disabled' end
  redis.call('SET', KEYS[1], cjson.encode(ledger))
  return 'accepted'
`
const quantity = (value: string) => typeof value === 'string' && /^[1-9][0-9]{0,77}$/.test(value) && BigInt(value) < 2n ** 256n
function checked(policy: ManagedFaucetPolicy) {
  const p = structuredClone(policy)
  if (typeof p.id !== 'string' || typeof p.version !== 'string' || typeof p.genesisHash !== 'string' || typeof p.treasuryAddress !== 'string' ||
    !/^[a-z0-9-]{1,64}$/.test(p.id) || !/^[a-zA-Z0-9._-]{1,64}$/.test(p.version) ||
    ![4221, 61999, 61997, 11155111, 84532, 421614, 97].includes(p.chainId) ||
    !/^0x[0-9a-f]{64}$/.test(p.genesisHash) || /^0x0+$/.test(p.genesisHash) ||
    !isAddress(p.treasuryAddress) || /^0x0{40}$/i.test(p.treasuryAddress) ||
    !quantity(p.amountBaseUnits) || !quantity(p.dailyCapBaseUnits)) throw new Error('Invalid managed faucet policy.')
  const limit = BigInt(p.dailyCapBaseUnits) / BigInt(p.amountBaseUnits)
  if (limit < 1n || limit > 4096n) throw new Error('Managed allocation count exceeds policy bounds.')
  const digest = keccak256(toHex(JSON.stringify([p.id, p.version, p.chainId, p.genesisHash, p.treasuryAddress.toLowerCase(), p.amountBaseUnits, p.dailyCapBaseUnits])))
  return { p, digest, limit: limit.toString(), key: `shipyard:managed-faucet:v1:${p.id}` }
}
/** The ledger and signer must agree on the exact reviewed allocation policy. */
export function managedFaucetPolicyDigest(policy: ManagedFaucetPolicy): string {
  return checked(policy).digest
}
function claimDigest(identity: ClaimIdentity) {
  if (typeof identity.requestId !== 'string' || typeof identity.recipient !== 'string' ||
    !/^[a-zA-Z0-9_-]{16,128}$/.test(identity.requestId) || !isAddress(identity.recipient) || /^0x0{40}$/i.test(identity.recipient))
    throw new Error('Invalid claim identity.')
  return keccak256(toHex(identity.requestId))
}
/** Offline reviewed provisioning template only. No Redis write or activation. */
export function initialManagedLedger(policy: ManagedFaucetPolicy): string {
  const { digest } = checked(policy)
  return JSON.stringify({ enabled: false, policy: digest, count: 0, active: false, days: {}, claims: {} })
}
export function managedClaims(policy: ManagedFaucetPolicy, redis: ClaimRedis, now = Date.now) {
  const { p, digest, limit, key } = checked(policy)
  return {
    async reserve(identity: ClaimIdentity): Promise<ClaimResult> {
      try {
        const request = claimDigest(identity), time = now()
        // Thirteen decimal digits survive default Redis cjson 14-digit encoding.
        if (!Number.isSafeInteger(time) || time < 0 || time > 9999999999999) return { status: 'disabled' }
        const day = String(Math.floor(time / 86400000))
        const token = crypto.randomUUID()
        const result = await redis.eval(MANAGED_CLAIM_SCRIPT, [key], [digest, 'reserve', request, day, limit, token, identity.recipient.toLowerCase(), '', '', String(time)])
        if (result === 'accepted') return { status: 'reserved', reservation: token }
        if (typeof result === 'string' && ['duplicate', 'conflict', 'busy', 'limited', 'cooldown', 'disabled', 'capacity'].includes(result)) return { status: result as Exclude<ClaimResult['status'], 'reserved'> }
      } catch { /* Ambiguous commit stays locked. Never automatically retry payment. */ }
      return { status: 'unknown' }
    },
    async reconcile(identity: ClaimIdentity, proof: unknown,
      verify: (proof: unknown) => Promise<ReconciledClaim | null>): Promise<'reconciled' | 'denied' | 'unknown'> {
      try {
        const original = { requestId: identity.requestId, recipient: identity.recipient }
        const request = claimDigest(original), evidence = await verify(proof)
        if (!evidence || evidence.finalized !== true || !['confirmed', 'failed'].includes(evidence.outcome) ||
          typeof evidence.sender !== 'string' || typeof evidence.recipient !== 'string' ||
          typeof evidence.reservation !== 'string' || typeof evidence.transactionHash !== 'string' ||
          evidence.sender.toLowerCase() !== p.treasuryAddress.toLowerCase() ||
          evidence.requestDigest !== request || evidence.recipient.toLowerCase() !== original.recipient.toLowerCase() ||
          evidence.chainId !== p.chainId || evidence.genesisHash !== p.genesisHash || evidence.amountBaseUnits !== p.amountBaseUnits ||
          !/^[0-9a-f-]{36}$/.test(evidence.reservation) || !/^0x[0-9a-f]{64}$/i.test(evidence.transactionHash) || /^0x0+$/i.test(evidence.transactionHash)) return 'denied'
        const result = await redis.eval(MANAGED_CLAIM_SCRIPT, [key], [digest, 'reconcile', request, '', limit,
          evidence.reservation, original.recipient.toLowerCase(), evidence.outcome, evidence.transactionHash.toLowerCase()])
        if (result === 'accepted') return 'reconciled'
        return typeof result === 'string' && ['duplicate', 'conflict', 'disabled'].includes(result) ? 'denied' : 'unknown'
      } catch { return 'unknown' }
    }
  }
}
