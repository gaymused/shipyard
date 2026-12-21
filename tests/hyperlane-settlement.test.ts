import { describe, expect, it } from 'vitest'
import { concatHex, encodeAbiParameters, encodeEventTopics, keccak256, padHex, toHex, zeroAddress, type Address, type Hex } from 'viem'
import { hyperlaneSettlementEvents, verifyHyperlaneSettlement, type HyperlaneReaderObservation, type HyperlaneSettlementPolicy } from '@/lib/bridge/hyperlane-settlement'
import { beginSettlement, observeSettlement } from '@/lib/settlement/monitor'

const address = (n: number) => padHex(toHex(n), { size: 20 }) as Address
const hash = (n: number) => padHex(toHex(n), { size: 32 })
type EventName = typeof hyperlaneSettlementEvents[number]['name']
function log(name: EventName, emitter: Address, args: Record<string, unknown>) {
  const data = name === 'Dispatch' ? encodeAbiParameters([{ type: 'bytes' }], [args.message as Hex]) :
    ['SentTransferRemote', 'ReceivedTransferRemote'].includes(name) ? encodeAbiParameters([{ type: 'uint256' }], [args.amountOrId as bigint]) :
      name === 'Transfer' ? encodeAbiParameters([{ type: 'uint256' }], [args.value as bigint]) : '0x' as Hex
  return { address: emitter, topics: encodeEventTopics({ abi: hyperlaneSettlementEvents, eventName: name, args: args as never }) as Hex[], data, removed: false }
}
function fixture(native = false) {
  const source = { chainId: native ? 84532 : 4221, domain: native ? 84532 : 4221, genesisHash: hash(1), mailbox: address(10), router: address(11) }
  const destination = { chainId: native ? 4221 : 84532, domain: native ? 4221 : 84532, genesisHash: hash(2), mailbox: address(20), router: address(21), asset: native ? zeroAddress : address(22) }
  const recipient = address(30), amount = 3n
  const message = concatHex([toHex(3, { size: 1 }), toHex(1, { size: 4 }), toHex(source.domain, { size: 4 }), padHex(source.router, { size: 32 }),
    toHex(destination.domain, { size: 4 }), padHex(destination.router, { size: 32 }), padHex(recipient, { size: 32 }), toHex(amount, { size: 32 })])
  const messageId = keccak256(message)
  const policy: HyperlaneSettlementPolicy = { source, destination, recipient, amount,
    identity: { routeId: 'test-route', routeVersion: '1', providerId: 'hyperlane', sourceChain: `eip155:${source.chainId}:${source.genesisHash}`,
      destinationChain: `eip155:${destination.chainId}:${destination.genesisHash}`, sourceTransaction: hash(100), messageId },
    readers: [{ providerId: 'reader-a', authorityId: 'operator-a' }, { providerId: 'reader-b', authorityId: 'operator-b' }],
    reviewReference: 'isolated-fixture-not-live', reviewedAt: 1000, expiresAt: 10000, maxObservationAgeMs: 5000 }
  const canonical = { number: 10n, hash: hash(101), parentHash: hash(102) }
  const sourceObservation: HyperlaneReaderObservation = { providerId: 'reader-a', observedAt: 2000, chainId: source.chainId, genesisHash: source.genesisHash,
    canonical, finalized: { number: 12n, hash: hash(103), parentHash: hash(104) }, receipt: { transactionHash: hash(100), blockNumber: 10n,
      blockHash: canonical.hash, status: 'success', logs: [
        log('Dispatch', source.mailbox, { sender: source.router, destination: destination.domain, recipient: padHex(destination.router, { size: 32 }), message }),
        log('DispatchId', source.mailbox, { messageId }),
        log('SentTransferRemote', source.router, { destination: destination.domain, recipient: padHex(recipient, { size: 32 }), amountOrId: amount }),
      ] } }
  const destinationCanonical = { number: 20n, hash: hash(201), parentHash: hash(202) }
  const destinationObservation: HyperlaneReaderObservation = { providerId: 'reader-a', observedAt: 2000, chainId: destination.chainId, genesisHash: destination.genesisHash,
    canonical: destinationCanonical, finalized: { number: 22n, hash: hash(203), parentHash: hash(204) },
    receipt: { transactionHash: hash(200), blockNumber: 20n, blockHash: destinationCanonical.hash, status: 'success', logs: [
      log('ProcessId', destination.mailbox, { messageId }),
      log('Process', destination.mailbox, { origin: source.domain, sender: padHex(source.router, { size: 32 }), recipient: destination.router }),
      log('ReceivedTransferRemote', destination.router, { origin: source.domain, recipient: padHex(recipient, { size: 32 }), amountOrId: amount }),
      ...native ? [] : [log('Transfer', destination.asset, { from: destination.router, to: recipient, value: amount })],
    ] }, credit: { asset: destination.asset, recipient, before: 20n, after: 23n,
      beforeBlock: { number: 19n, hash: destinationCanonical.parentHash, parentHash: hash(205) }, afterBlock: destinationCanonical } }
  const pair = (o: HyperlaneReaderObservation) => [structuredClone(o), { ...structuredClone(o), providerId: 'reader-b' }]
  return { policy, source: pair(sourceObservation), destination: pair(destinationObservation), now: 2100 }
}
function modifyBoth(input: ReturnType<typeof fixture>, side: 'source' | 'destination', mutate: (o: HyperlaneReaderObservation) => void) {
  input[side].forEach(mutate)
  return input
}
describe('read-only Hyperlane settlement verification', () => {
  it.each([false, true])('verifies exact finalized source, delivery and pinned recipient credit; native=%s', native => {
    const input = fixture(native), result = verifyHyperlaneSettlement(input)
    expect(result.status).toBe('verified')
    expect(result.executionEnabled).toBe(false)
    if (result.status !== 'verified') throw Error(result.reason)
    const state = result.observations.reduce(observeSettlement, beginSettlement(input.policy.identity))
    expect(state.status).toBe('destination-verified')
  })
  it('rejects providers with duplicate identities, shared authority, no review or disagreement', () => {
    for (const mutate of [
      (i: ReturnType<typeof fixture>) => { i.source[1].providerId = 'reader-a' },
      (i: ReturnType<typeof fixture>) => { i.policy.readers = [{ providerId: 'reader-a', authorityId: 'operator-a' }, { providerId: 'reader-b', authorityId: 'operator-a' }] },
      (i: ReturnType<typeof fixture>) => { i.source[1].providerId = 'unknown' },
      (i: ReturnType<typeof fixture>) => { i.destination[1].credit!.after = 24n },
      (i: ReturnType<typeof fixture>) => { i.source[1].finalized.hash = hash(900) },
    ]) { const input = fixture(); mutate(input); expect(verifyHyperlaneSettlement(input).status).toBe('unknown') }
  })
  it.each(['source', 'destination'] as const)('rejects failure, reorg, unfinalized state, removed logs and stale reads on %s', side => {
    for (const mutate of [
      (o: HyperlaneReaderObservation) => { o.receipt.status = 'reverted' },
      (o: HyperlaneReaderObservation) => { o.canonical.hash = hash(900) },
      (o: HyperlaneReaderObservation) => { o.finalized.number = 0n },
      (o: HyperlaneReaderObservation) => { o.receipt.logs[0].removed = true },
      (o: HyperlaneReaderObservation) => { o.observedAt = 999 },
      (o: HyperlaneReaderObservation) => { o.observedAt = 2101 },
      (o: HyperlaneReaderObservation) => { o.chainId = 42424242 },
      (o: HyperlaneReaderObservation) => { o.genesisHash = hash(900) },
    ]) expect(verifyHyperlaneSettlement(modifyBoth(fixture(), side, mutate)).status).toBe('unknown')
  })
  it('rejects wrong original transaction, message identifier, route, recipient, amount and expired policy', () => {
    for (const mutate of [
      (p: HyperlaneSettlementPolicy) => { p.identity.sourceTransaction = hash(900) },
      (p: HyperlaneSettlementPolicy) => { p.identity.messageId = hash(900) },
      (p: HyperlaneSettlementPolicy) => { p.identity.sourceChain = p.identity.destinationChain },
      (p: HyperlaneSettlementPolicy) => { p.recipient = address(900) },
      (p: HyperlaneSettlementPolicy) => { p.amount++ },
      (p: HyperlaneSettlementPolicy) => { p.expiresAt = 2100 },
      (p: HyperlaneSettlementPolicy) => { p.destination.router = address(900) },
    ]) { const input = fixture(); mutate(input.policy); expect(verifyHyperlaneSettlement(input).status).toBe('unknown') }
  })
  it.each(['source', 'destination'] as const)('rejects missing, duplicate, wrong-emitter and malformed protocol logs on %s', side => {
    for (const mutate of [
      (o: HyperlaneReaderObservation) => { o.receipt.logs = o.receipt.logs.slice(1) },
      (o: HyperlaneReaderObservation) => { o.receipt.logs = [...o.receipt.logs, o.receipt.logs[0]] },
      (o: HyperlaneReaderObservation) => { o.receipt.logs[0].address = address(900) },
      (o: HyperlaneReaderObservation) => { o.receipt.logs[0].data = `${o.receipt.logs[0].data}00` },
      (o: HyperlaneReaderObservation) => { o.receipt.logs[0].topics = [] },
    ]) expect(verifyHyperlaneSettlement(modifyBoth(fixture(), side, mutate)).status).toBe('unknown')
  })
  it('rejects wrong payout asset, credit amount, wallet, parent and non-atomic credit snapshots', () => {
    for (const mutate of [
      (o: HyperlaneReaderObservation) => { o.credit!.asset = address(900) },
      (o: HyperlaneReaderObservation) => { o.credit!.recipient = address(900) },
      (o: HyperlaneReaderObservation) => { o.credit!.after++ },
      (o: HyperlaneReaderObservation) => { o.credit!.beforeBlock.hash = hash(900) },
      (o: HyperlaneReaderObservation) => { o.credit!.beforeBlock.number-- },
      (o: HyperlaneReaderObservation) => { o.credit!.afterBlock = { ...o.credit!.afterBlock, hash: hash(900) } },
      (o: HyperlaneReaderObservation) => { delete o.credit },
      (o: HyperlaneReaderObservation) => { o.receipt.logs = o.receipt.logs.slice(0, 3) },
    ]) expect(verifyHyperlaneSettlement(modifyBoth(fixture(), 'destination', mutate)).status).toBe('unknown')
  })
  it('rejects another ProcessId, origin, receiver and token amount despite successful receipts', () => {
    for (const logs of [
      (i: ReturnType<typeof fixture>) => log('ProcessId', i.policy.destination.mailbox, { messageId: hash(900) }),
      (i: ReturnType<typeof fixture>) => log('Process', i.policy.destination.mailbox, { origin: 123, sender: padHex(i.policy.source.router, { size: 32 }), recipient: i.policy.destination.router }),
      (i: ReturnType<typeof fixture>) => log('ReceivedTransferRemote', i.policy.destination.router, { origin: i.policy.source.domain, recipient: padHex(address(900), { size: 32 }), amountOrId: i.policy.amount }),
      (i: ReturnType<typeof fixture>) => log('Transfer', i.policy.destination.asset, { from: i.policy.destination.router, to: i.policy.recipient, value: i.policy.amount + 1n }),
    ]) {
      const input = fixture(), replacement = logs(input)
      modifyBoth(input, 'destination', o => { o.receipt.logs = o.receipt.logs.map(l => l.topics[0] === replacement.topics[0] ? replacement : l) })
      expect(verifyHyperlaneSettlement(input).status).toBe('unknown')
    }
  })
  it('rejects altered packed fields and extra metadata even when every message identifier is recalculated', () => {
    for (const offset of [0, 5, 9, 41, 45, 77, 109, 141]) {
      const input = fixture(), p = input.policy
      const original = concatHex([toHex(3, { size: 1 }), toHex(1, { size: 4 }), toHex(p.source.domain, { size: 4 }), padHex(p.source.router, { size: 32 }),
        toHex(p.destination.domain, { size: 4 }), padHex(p.destination.router, { size: 32 }), padHex(p.recipient, { size: 32 }), toHex(p.amount, { size: 32 })])
      const start = 2 + offset * 2
      const changed = `${original.slice(0, start)}ff${original.slice(start + 2)}` as Hex
      p.identity.messageId = keccak256(changed)
      modifyBoth(input, 'source', o => {
        o.receipt.logs = [log('Dispatch', p.source.mailbox, { sender: p.source.router, destination: p.destination.domain,
          recipient: padHex(p.destination.router, { size: 32 }), message: changed }),
        log('DispatchId', p.source.mailbox, { messageId: p.identity.messageId }), o.receipt.logs[2]]
      })
      modifyBoth(input, 'destination', o => {
        o.receipt.logs = [log('ProcessId', p.destination.mailbox, { messageId: p.identity.messageId }), ...o.receipt.logs.slice(1)]
      })
      expect(verifyHyperlaneSettlement(input).status).toBe('unknown')
    }
  })
  it('rejects oversized inputs and leaves caller-owned data unchanged', () => {
    const input = fixture(), before = structuredClone(input)
    expect(verifyHyperlaneSettlement(input).status).toBe('verified')
    expect(input).toEqual(before)
    modifyBoth(input, 'source', o => { o.receipt.logs = Array.from({ length: 257 }, () => o.receipt.logs[0]) })
    expect(verifyHyperlaneSettlement(input).status).toBe('unknown')
  })
  it('requires positive monitor timestamps and canonical indexed address padding', () => {
    for (const now of [0, 1, -1, 1.5, Number.NaN]) {
      expect(verifyHyperlaneSettlement({ ...fixture(), now }).status).toBe('unknown')
    }
    const input = fixture()
    modifyBoth(input, 'source', o => {
      const original = o.receipt.logs[0].topics[1]
      o.receipt.logs[0].topics = o.receipt.logs[0].topics.map((topic, index) => index === 1 ? `0x01${original.slice(4)}` as Hex : topic)
    })
    expect(verifyHyperlaneSettlement(input)).toEqual({ status: 'unknown', executionEnabled: false,
      reason: 'Settlement verification unavailable or inconsistent.' })
  })
})
