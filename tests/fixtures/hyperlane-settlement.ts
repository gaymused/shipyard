import { concatHex, encodeAbiParameters, encodeEventTopics, keccak256, padHex, toHex, zeroAddress, type Address, type Hex } from 'viem'
import { hyperlaneSettlementEvents, type HyperlaneReaderObservation, type HyperlaneSettlementPolicy } from '@/lib/bridge/hyperlane-settlement'
const address = (n: number) => padHex(toHex(n), { size: 20 }) as Address
const hash = (n: number) => padHex(toHex(n), { size: 32 })
type EventName = typeof hyperlaneSettlementEvents[number]['name']
function log(name: EventName, emitter: Address, args: Record<string, unknown>) {
  const data = name === 'Dispatch' ? encodeAbiParameters([{ type: 'bytes' }], [args.message as Hex]) :
    ['SentTransferRemote', 'ReceivedTransferRemote'].includes(name) ? encodeAbiParameters([{ type: 'uint256' }], [args.amountOrId as bigint]) :
      name === 'Transfer' ? encodeAbiParameters([{ type: 'uint256' }], [args.value as bigint]) : '0x' as Hex
  return { address: emitter, topics: encodeEventTopics({ abi: hyperlaneSettlementEvents, eventName: name, args: args as never }) as Hex[], data, removed: false }
}
export function hyperlaneSettlementFixture(native = false) {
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

