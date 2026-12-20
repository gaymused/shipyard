import 'server-only'
import { BLOCKCHAINS } from '@/lib/genlayer/networks'
import type { FaucetSigningRecord } from './restricted-signer'
import type { PublicClaimCanonicalReceipt } from './public-settlement'

export interface QualifiedClaimRpc {
  /** Distinct, independently qualified operator authority, not an arbitrary URL alias. */
  authority: string
  request(method: string, params: unknown[], signal: AbortSignal): Promise<unknown>
}
const hash = (v: unknown): v is string => typeof v === 'string' && /^0x[0-9a-f]{64}$/.test(v) && !/^0x0+$/.test(v)
function obj(v: unknown): Record<string, unknown> { if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error(); return v as Record<string, unknown> }
function quantity(v: unknown) { if (typeof v !== 'string' || !/^0x(?:0|[1-9a-f][0-9a-f]{0,63})$/.test(v)) throw Error(); return BigInt(v) }
function integer(v: unknown) { const n = quantity(v); if (n > BigInt(Number.MAX_SAFE_INTEGER)) throw Error(); return Number(n) }
function hex(v: bigint) { return `0x${v.toString(16)}` }
const chain = BLOCKCHAINS['genlayer-testnet']

/** Read-only, bounded RPC acquisition. Provider authentication/independence must
 * be qualified by the operator before injection; matching RPCs are not a proof
 * of independent settlement. There is no endpoint selection or signing API. */
export function publicCanonicalClaimReader(providers: readonly QualifiedClaimRpc[], options: { now?: () => number; maximumFinalizedAgeMs: number }) {
  if (providers.length !== 2 || providers.some(p => !/^[a-zA-Z0-9_-]{1,64}$/.test(p.authority)) || providers[0].authority === providers[1].authority ||
      !Number.isSafeInteger(options.maximumFinalizedAgeMs) || options.maximumFinalizedAgeMs < 1000 || options.maximumFinalizedAgeMs > 86400000) throw Error('Qualified independent providers required.')
  const peers = providers.map(provider => Object.freeze({ authority: provider.authority, request: provider.request.bind(provider) })), now = options.now ?? Date.now
  return async ({ record }: Readonly<{ requestId: string; record: FaucetSigningRecord }>): Promise<PublicClaimCanonicalReceipt | null> => {
    const controller = new AbortController(), deadline = setTimeout(() => controller.abort(), 15000)
    try {
      const snapshot = structuredClone(record), original = snapshot.hash, intent = snapshot.intent, at = now()
      if (!hash(original) || intent.chainId !== chain.chainId || intent.genesisHash !== chain.genesisHash || !Number.isSafeInteger(at) || at < 0) return null
      const evidence = await Promise.all(peers.map(async provider => {
        let calls = 0
        async function rpc(method: string, params: unknown[]) {
          if (++calls > 24 || controller.signal.aborted) throw Error()
          const result = await new Promise<unknown>((resolve, reject) => {
            const abort = () => reject(Error())
            controller.signal.addEventListener('abort', abort, { once: true })
            Promise.resolve().then(() => provider.request(method, params, controller.signal)).then(resolve, reject)
              .finally(() => controller.signal.removeEventListener('abort', abort))
          })
          if (JSON.stringify(result).length > 1048576) throw Error()
          return result
        }
        try {
          const [identity, genesis, txRaw, receiptRaw, finalizedRaw] = await Promise.all([
            rpc('eth_chainId', []), rpc('eth_getBlockByNumber', ['0x0', false]), rpc('eth_getTransactionByHash', [original]),
            rpc('eth_getTransactionReceipt', [original]), rpc('eth_getBlockByNumber', ['finalized', false]),
          ])
          if (integer(identity) !== chain.chainId || obj(genesis).hash !== chain.genesisHash) throw Error()
          const tx = obj(txRaw), receipt = obj(receiptRaw), finalized = obj(finalizedRaw), height = quantity(tx.blockNumber)
          const timestamp = integer(finalized.timestamp) * 1000
          if (height === 0n || !hash(finalized.hash) || quantity(finalized.number) < height || timestamp > at || at - timestamp > options.maximumFinalizedAgeMs) throw Error()
          const [beforeRaw, afterRaw] = await Promise.all([rpc('eth_getBlockByNumber', [hex(height - 1n), false]), rpc('eth_getBlockByNumber', [hex(height), false])])
          const before = obj(beforeRaw), after = obj(afterRaw)
          if (!hash(before.hash) || !hash(after.hash) || quantity(before.number) !== height - 1n || quantity(after.number) !== height || after.parentHash !== before.hash ||
              tx.hash !== original || tx.blockHash !== after.hash || receipt.blockHash !== after.hash || receipt.transactionHash !== original || quantity(receipt.blockNumber) !== height ||
              !Array.isArray(after.transactions) || after.transactions.length > 16384 || !after.transactions.every(hash) || after.transactions.filter(x => x === original).length !== 1) throw Error()
          const finalizedAt = integer(after.timestamp) * 1000
          if (!Number.isSafeInteger(finalizedAt) || finalizedAt > timestamp || finalizedAt > at) throw Error()
          const [senderBefore, recipientBefore, nonceBefore, senderAfter, recipientAfter, nonceAfter] = await Promise.all([
            rpc('eth_getBalance', [intent.sender, hex(height - 1n)]), rpc('eth_getBalance', [intent.recipient, hex(height - 1n)]), rpc('eth_getTransactionCount', [intent.sender, hex(height - 1n)]),
            rpc('eth_getBalance', [intent.sender, hex(height)]), rpc('eth_getBalance', [intent.recipient, hex(height)]), rpc('eth_getTransactionCount', [intent.sender, hex(height)]),
          ])
          // Re-check canonical hashes after number-based account observations.
          const [checkBefore, checkAfter, checkFinalized] = await Promise.all([rpc('eth_getBlockByNumber', [hex(height - 1n), false]), rpc('eth_getBlockByNumber', [hex(height), false]), rpc('eth_getBlockByNumber', [hex(quantity(finalized.number)), false])])
          if (obj(checkBefore).hash !== before.hash || obj(checkAfter).hash !== after.hash || obj(checkFinalized).hash !== finalized.hash) throw Error()
          if (tx.type !== '0x2' || !['0x0', '0x1'].includes(String(receipt.status)) || !Array.isArray(receipt.logs)) throw Error()
          return { checkpoint: { height: quantity(finalized.number), hash: finalized.hash, timestamp }, receipt: { finalizedAt, observation: { chainId: chain.chainId, genesisHash: chain.genesisHash,
            transaction: { hash: original, from: String(tx.from), to: String(tx.to), nonce: integer(tx.nonce), value: quantity(tx.value), input: String(tx.input), chainId: integer(tx.chainId), type: 'eip1559', gas: quantity(tx.gas), maxFeePerGas: quantity(tx.maxFeePerGas), blockHash: String(tx.blockHash), blockNumber: height },
            receipt: { transactionHash: original, from: String(receipt.from), to: String(receipt.to), blockHash: String(receipt.blockHash), blockNumber: height, status: receipt.status === '0x1' ? 'success' as const : 'reverted' as const, gasUsed: quantity(receipt.gasUsed), effectiveGasPrice: quantity(receipt.effectiveGasPrice), contractAddress: receipt.contractAddress === null ? null : String(receipt.contractAddress), logs: receipt.logs },
            before: { height: height - 1n, hash: before.hash, senderBalance: quantity(senderBefore), recipientBalance: quantity(recipientBefore), senderNonce: integer(nonceBefore) },
            after: { height, hash: after.hash, parentHash: String(after.parentHash), transactionHashes: after.transactions as string[], senderBalance: quantity(senderAfter), recipientBalance: quantity(recipientAfter), senderNonce: integer(nonceAfter) },
            finalizedHeight: quantity(finalized.number), canonicalBlockHash: after.hash } } }
        } finally { /* The shared deadline remains active through agreement checks. */ }
      }))
      const [first, second] = evidence
      if (first.checkpoint.height === second.checkpoint.height) {
        if (first.checkpoint.hash !== second.checkpoint.hash) return null
      } else {
        const higherIndex = first.checkpoint.height > second.checkpoint.height ? 0 : 1
        const lower = evidence[1 - higherIndex].checkpoint
        if (controller.signal.aborted) return null
        try {
          const ancestor = await new Promise<unknown>((resolve, reject) => {
            const abort = () => reject(Error())
            controller.signal.addEventListener('abort', abort, { once: true })
            Promise.resolve().then(() => peers[higherIndex].request('eth_getBlockByNumber', [hex(lower.height), false], controller.signal)).then(resolve, reject)
              .finally(() => controller.signal.removeEventListener('abort', abort))
          })
          if (JSON.stringify(ancestor).length > 1048576 || quantity(obj(ancestor).number) !== lower.height || obj(ancestor).hash !== lower.hash) return null
        } finally { /* Shared acquisition deadline includes ancestry reads. */ }
      }
      const completedAt = now()
      if (controller.signal.aborted || !Number.isSafeInteger(completedAt) || completedAt < at || evidence.some(item =>
        item.checkpoint.timestamp > completedAt || completedAt - item.checkpoint.timestamp > options.maximumFinalizedAgeMs)) return null
      const receipts = evidence.map(item => item.receipt)
      const normalized = (value: PublicClaimCanonicalReceipt) => JSON.stringify({ ...value, observation: { ...value.observation, finalizedHeight: 0n } }, (_, v) => typeof v === 'bigint' ? `${v}n` : v)
      if (normalized(receipts[0]) !== normalized(receipts[1])) return null
      receipts[0].observation.finalizedHeight = receipts[0].observation.finalizedHeight < receipts[1].observation.finalizedHeight ? receipts[0].observation.finalizedHeight : receipts[1].observation.finalizedHeight
      return receipts[0]
    } catch { return null } finally { controller.abort(); clearTimeout(deadline) }
  }
}
