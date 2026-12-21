import 'server-only'
import { decodeEventLog, encodeAbiParameters, isAddress, keccak256, padHex, parseAbi, toHex, zeroAddress, type Address, type Hex } from 'viem'
import type { SettlementIdentity, SettlementObservation } from '@/lib/settlement/monitor'

// Hyperlane IMailbox.sol, Message.sol and token/libs/TokenMessage.sol.
// Supports the inspected version-three, 64-byte fungible token body only.
export const hyperlaneSettlementEvents = parseAbi([
  'event Dispatch(address indexed sender,uint32 indexed destination,bytes32 indexed recipient,bytes message)',
  'event DispatchId(bytes32 indexed messageId)',
  'event ProcessId(bytes32 indexed messageId)',
  'event Process(uint32 indexed origin,bytes32 indexed sender,address indexed recipient)',
  'event SentTransferRemote(uint32 indexed destination,bytes32 indexed recipient,uint256 amountOrId)',
  'event ReceivedTransferRemote(uint32 indexed origin,bytes32 indexed recipient,uint256 amountOrId)',
  'event Transfer(address indexed from,address indexed to,uint256 value)',
])
type Header = { number: bigint; hash: Hex; parentHash: Hex }
type Log = { address: Address; topics: readonly Hex[]; data: Hex; removed: boolean }
type Receipt = { transactionHash: Hex; blockNumber: bigint; blockHash: Hex; status: 'success' | 'reverted'; logs: readonly Log[] }
type Endpoint = { chainId: number; genesisHash: Hex; domain: number; mailbox: Address; router: Address }
export type HyperlaneReaderObservation = {
  providerId: string
  observedAt: number
  chainId: number
  genesisHash: Hex
  canonical: Header
  finalized: Header
  receipt: Receipt
  credit?: { asset: Address; recipient: Address; before: bigint; after: bigint; beforeBlock: Header; afterBlock: Header }
}
export type HyperlaneSettlementPolicy = {
  identity: SettlementIdentity
  source: Endpoint
  destination: Endpoint & { asset: Address }
  recipient: Address
  amount: bigint
  /** Installed server-side after independent route and reader review. Distinct
   * authority IDs identify operators, not two URLs controlled by one operator. */
  readers: readonly { providerId: string; authorityId: string }[]
  reviewReference: string
  reviewedAt: number
  expiresAt: number
  maxObservationAgeMs: number
}
const hash = (v: unknown): v is Hex => typeof v === 'string' && /^0x[0-9a-f]{64}$/i.test(v) && !/^0x0{64}$/i.test(v)
const addr = (v: unknown): v is Address => typeof v === 'string' && isAddress(v) && v.toLowerCase() !== zeroAddress
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const domainWord = (domain: number) => padHex(toHex(domain), { size: 32 })
const bounded = (n: bigint) => typeof n === 'bigint' && n >= 0n && n < 2n ** 256n
const encoded = (v: unknown) => JSON.stringify(v, (_, x) => typeof x === 'bigint' ? x.toString() : x)
const chain = (e: Endpoint) => `eip155:${e.chainId}:${e.genesisHash}`
function header(h: Header) { return h && bounded(h.number) && hash(h.hash) && hash(h.parentHash) }
function endpoint(e: Endpoint) {
  return e && Number.isSafeInteger(e.chainId) && [4221, 84532].includes(e.chainId) &&
    e.domain === e.chainId && hash(e.genesisHash) && addr(e.mailbox) && addr(e.router)
}
function decoded(log: Log) {
  if (!addr(log.address) || log.removed !== false || !Array.isArray(log.topics) ||
      log.topics.length < 1 || log.topics.length > 4 || !log.topics.every(hash) ||
      typeof log.data !== 'string' || !/^0x(?:[0-9a-f]{2})*$/i.test(log.data) || log.data.length > 2048) throw Error('Malformed log.')
  try { return decodeEventLog({ abi: hyperlaneSettlementEvents, data: log.data, topics: log.topics as [Hex, ...Hex[]], strict: true }) }
  catch { return null }
}
function one(logs: readonly Log[], emitter: Address, name: string) {
  const found = logs.map(log => ({ log, event: decoded(log) })).filter(x => x.event?.eventName === name && same(x.log.address, emitter))
  if (found.length !== 1) throw Error('Missing or ambiguous protocol event.')
  return found[0]
}
function pair(policy: HyperlaneSettlementPolicy, endpoint: Endpoint, observations: readonly HyperlaneReaderObservation[], now: number): HyperlaneReaderObservation {
  if (!Array.isArray(observations) || observations.length !== 2) throw Error('Two readers required.')
  const authorities = observations.map(o => policy.readers.find(r => r.providerId === o.providerId)?.authorityId)
  if (observations[0].providerId === observations[1].providerId || authorities.some(x => !x) || authorities[0] === authorities[1])
    throw Error('Independent reviewed readers required.')
  for (const o of observations) {
    if (!Number.isSafeInteger(o.observedAt) || o.observedAt < policy.reviewedAt || o.observedAt > now ||
        now - o.observedAt > policy.maxObservationAgeMs || o.chainId !== endpoint.chainId || !same(o.genesisHash, endpoint.genesisHash) ||
        !header(o.canonical) || !header(o.finalized) || o.finalized.number < o.canonical.number ||
        (o.finalized.number === o.canonical.number && !same(o.finalized.hash, o.canonical.hash)) ||
        !o.receipt || o.receipt.status !== 'success' || !hash(o.receipt.transactionHash) ||
        o.receipt.blockNumber !== o.canonical.number || !same(o.receipt.blockHash, o.canonical.hash) ||
        !Array.isArray(o.receipt.logs) || o.receipt.logs.length === 0 || o.receipt.logs.length > 256) throw Error('Unqualified receipt observation.')
  }
  const comparable = (o: HyperlaneReaderObservation) => encoded({ ...o, providerId: undefined, observedAt: undefined })
  if (comparable(observations[0]) !== comparable(observations[1])) throw Error('Reader disagreement.')
  return observations[0]
}

/** Pure, fail-closed protocol verification for trusted server-side readers.
 * It authenticates no RPC provider by itself. The caller must qualify readers,
 * canonical ancestry/finality, runtime and route authority separately, then read
 * both providers at identical pinned blocks. Client-supplied observations are
 * never admissible. No transaction, retry, cancellation or execution is granted. */
export function verifyHyperlaneSettlement(input: { policy: HyperlaneSettlementPolicy; source: readonly HyperlaneReaderObservation[];
  destination: readonly HyperlaneReaderObservation[]; now: number }):
  { status: 'verified'; observations: readonly SettlementObservation[]; executionEnabled: false } |
  { status: 'unknown'; reason: string; executionEnabled: false } {
  try {
    const { policy: p, now } = input
    if (!p || !endpoint(p.source) || !endpoint(p.destination) || p.source.chainId === p.destination.chainId ||
        !addr(p.recipient) || !isAddress(p.destination.asset) || !bounded(p.amount) || p.amount === 0n ||
        !Number.isSafeInteger(now) || now < 2 || !Number.isSafeInteger(p.reviewedAt) || p.reviewedAt < 0 || p.reviewedAt > now ||
        !Number.isSafeInteger(p.expiresAt) || p.expiresAt <= now || p.expiresAt - p.reviewedAt > 86400000 ||
        !Number.isSafeInteger(p.maxObservationAgeMs) || p.maxObservationAgeMs < 1 || p.maxObservationAgeMs > 300000 ||
        !p.reviewReference?.trim() || !Array.isArray(p.readers) || p.readers.length < 2 || p.readers.length > 8 ||
        new Set(p.readers.map(r => r.providerId)).size !== p.readers.length ||
        !p.readers.every(r => r.providerId?.trim() && r.authorityId?.trim()) ||
        !p.identity || p.identity.providerId !== 'hyperlane' || !p.identity.routeId?.trim() || !p.identity.routeVersion?.trim() ||
        p.identity.sourceChain !== chain(p.source) || p.identity.destinationChain !== chain(p.destination) ||
        !hash(p.identity.messageId) || !hash(p.identity.sourceTransaction)) throw Error('Invalid reviewed settlement policy.')
    const s = pair(p, p.source, input.source, now), d = pair(p, p.destination, input.destination, now)
    if (!same(s.receipt.transactionHash, p.identity.sourceTransaction)) throw Error('Original transaction changed.')
    const dispatch = one(s.receipt.logs, p.source.mailbox, 'Dispatch')
    if (dispatch.event?.eventName !== 'Dispatch') throw Error('Dispatch required.')
    const a = dispatch.event.args, message = a.message
    if (dispatch.log.topics.length !== 4 || !same(dispatch.log.topics[1], padHex(p.source.router, { size: 32 })) ||
        !same(dispatch.log.topics[2], domainWord(p.destination.domain)) ||
        !same(dispatch.log.data, encodeAbiParameters([{ type: 'bytes' }], [message])) ||
        !same(a.sender, p.source.router) || a.destination !== p.destination.domain ||
        !same(a.recipient, padHex(p.destination.router, { size: 32 })) || !/^0x[0-9a-f]{282}$/i.test(message) ||
        !same(keccak256(message), p.identity.messageId)) throw Error('Unbound source message.')
    const slice = (start: number, end: number) => `0x${message.slice(2 + start * 2, 2 + end * 2)}` as Hex
    if (BigInt(slice(0, 1)) !== 3n || BigInt(slice(5, 9)) !== BigInt(p.source.domain) ||
        !same(slice(9, 41), padHex(p.source.router, { size: 32 })) || BigInt(slice(41, 45)) !== BigInt(p.destination.domain) ||
        !same(slice(45, 77), padHex(p.destination.router, { size: 32 })) ||
        !same(slice(77, 109), padHex(p.recipient, { size: 32 })) || BigInt(slice(109, 141)) !== p.amount)
      throw Error('Message payload mismatch.')
    const dispatchId = one(s.receipt.logs, p.source.mailbox, 'DispatchId')
    const sent = one(s.receipt.logs, p.source.router, 'SentTransferRemote')
    const processedId = one(d.receipt.logs, p.destination.mailbox, 'ProcessId')
    const processed = one(d.receipt.logs, p.destination.mailbox, 'Process')
    const received = one(d.receipt.logs, p.destination.router, 'ReceivedTransferRemote')
    if (dispatchId.event?.eventName !== 'DispatchId' || processedId.event?.eventName !== 'ProcessId' ||
        dispatchId.log.topics.length !== 2 || dispatchId.log.data !== '0x' || processedId.log.topics.length !== 2 || processedId.log.data !== '0x' ||
        !same(dispatchId.event.args.messageId, p.identity.messageId) || !same(processedId.event.args.messageId, p.identity.messageId) ||
        processed.event?.eventName !== 'Process' || processed.log.topics.length !== 4 || processed.log.data !== '0x' ||
        processed.event.args.origin !== p.source.domain || !same(processed.log.topics[1], domainWord(p.source.domain)) ||
        !same(processed.log.topics[3], padHex(p.destination.router, { size: 32 })) ||
        !same(processed.event.args.sender, padHex(p.source.router, { size: 32 })) ||
        !same(processed.event.args.recipient, p.destination.router) || sent.event?.eventName !== 'SentTransferRemote' ||
        received.event?.eventName !== 'ReceivedTransferRemote' || sent.log.topics.length !== 3 || received.log.topics.length !== 3 ||
        sent.log.data.length !== 66 || received.log.data.length !== 66 ||
        !same(sent.log.topics[1], domainWord(p.destination.domain)) || !same(received.log.topics[1], domainWord(p.source.domain)) ||
        sent.event.args.destination !== p.destination.domain ||
        received.event.args.origin !== p.source.domain || !same(sent.event.args.recipient, padHex(p.recipient, { size: 32 })) ||
        !same(received.event.args.recipient, padHex(p.recipient, { size: 32 })) ||
        sent.event.args.amountOrId !== p.amount || received.event.args.amountOrId !== p.amount) throw Error('Protocol receipt mismatch.')
    const credit = d.credit
    if (!credit || !same(credit.asset, p.destination.asset) || !same(credit.recipient, p.recipient) ||
        !bounded(credit.before) || !bounded(credit.after) || credit.after - credit.before !== p.amount ||
        !header(credit.beforeBlock) || !header(credit.afterBlock) || credit.beforeBlock.number + 1n !== d.canonical.number ||
        !same(credit.beforeBlock.hash, d.canonical.parentHash) || encoded(credit.afterBlock) !== encoded(d.canonical))
      throw Error('Unverified destination credit.')
    if (!same(p.destination.asset, zeroAddress)) {
      const transfer = one(d.receipt.logs, p.destination.asset, 'Transfer')
      if (transfer.event?.eventName !== 'Transfer' || transfer.log.topics.length !== 3 || transfer.log.data.length !== 66 ||
          !same(transfer.log.topics[1], padHex(p.destination.router, { size: 32 })) ||
          !same(transfer.log.topics[2], padHex(p.recipient, { size: 32 })) ||
          !same(transfer.event.args.from, p.destination.router) || !same(transfer.event.args.to, p.recipient) ||
          transfer.event.args.value !== p.amount) throw Error('Destination asset transfer mismatch.')
    }
    return { status: 'verified', executionEnabled: false, observations: [
      { identity: structuredClone(p.identity), kind: 'source-confirmed', observedAt: now - 1 },
      { identity: structuredClone(p.identity), kind: 'destination-verified', observedAt: now,
        destinationProof: { independentlyVerified: true, messageId: p.identity.messageId, destinationChain: p.identity.destinationChain } },
    ] }
  } catch {
    return { status: 'unknown', reason: 'Settlement verification unavailable or inconsistent.', executionEnabled: false }
  }
}
