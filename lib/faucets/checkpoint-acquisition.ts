import 'server-only'
import { decodeEventLog, parseAbi, sha256, toEventSelector, toFunctionSelector, toHex, type Hex } from 'viem'
import { verifyContractProof, type ContractProofPolicy, type ProofReader } from '@/lib/guardian/contract-proof'
import { BLOCKCHAINS } from '@/lib/genlayer/networks'
import { hashExecutionHeader } from '@/lib/genlayer/rollup-header'
import type { QualifiedClaimRpc } from './public-canonical-reader'

export interface CheckpointReference { number: string; hash: string; l1Number: string; l1Hash: string }
export interface CheckpointAcquisitionPolicy {
  version: 1
  reviewReference: string
  reviewedAt: number
  expiresAt: number
  maximumL1AgeMs: number
  maximumL2AgeMs: number
  /** Independent server review supplies topology and runtime identities. */
  contracts: [ContractProofPolicy, ContractProofPolicy, ContractProofPolicy]
  authorityIds: [string, string]
}
const eventAbi = parseAbi(['event AssertionConfirmed(bytes32 indexed assertionHash, bytes32 blockHash, bytes32 sendRoot)'])
const methods = new Set(['eth_chainId', 'eth_getBlockByNumber', 'eth_getBlockByHash', 'eth_getCode', 'eth_getStorageAt', 'eth_call', 'eth_getLogs', 'eth_getTransactionReceipt'])
const H = /^0x[0-9a-f]{64}$/, Q = /^0x(?:0|[1-9a-f][0-9a-f]{0,63})$/
function object(v: unknown): Record<string, unknown> { if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error(); return v as Record<string, unknown> }
function number(v: unknown) { if (typeof v !== 'string' || !Q.test(v)) throw Error(); return BigInt(v) }
function hash(v: unknown): asserts v is Hex { if (typeof v !== 'string' || !H.test(v) || /^0x0+$/.test(v)) throw Error() }
const hex = (n: bigint) => `0x${n.toString(16)}`
const sepolia = { chainId: 11155111, genesisHash: '0x25a5cc106eea7138acab33231d7160d69cb777ee0c2c553fcddf5138993e6dd9' }

/** Server-only bounded discovery. Neither the expected digest nor provider IDs
 * authenticate an operator. Reviewed configuration and independent authorities
 * are operational prerequisites. Candidate output never enables execution or
 * installs policy. The caller persists monotonic references atomically before
 * treating any later observation as current. */
export function checkpointAcquisition(config: {
  policyJson: string; expectedDigest: Hex; providers: readonly QualifiedClaimRpc[]; l2: QualifiedClaimRpc
  enabled: () => Promise<boolean>; now?: () => number
}) {
  if (typeof config.policyJson !== 'string' || config.policyJson.length > 32768 || sha256(toHex(config.policyJson)) !== config.expectedDigest) throw Error('Reviewed acquisition policy required.')
  const p = JSON.parse(config.policyJson) as CheckpointAcquisitionPolicy
  const expectedDigest = config.expectedDigest
  // Guardian policy contains bigint pinned heights; JSON stores canonical quantities.
  for (const contract of p.contracts) contract.pinnedBlock.number = number(contract.pinnedBlock.number)
  if (p.version !== 1 || !/^[a-zA-Z0-9_.:/-]{8,256}$/.test(p.reviewReference) ||
      ![p.reviewedAt, p.expiresAt, p.maximumL1AgeMs, p.maximumL2AgeMs].every(Number.isSafeInteger) ||
      p.reviewedAt < 0 || p.expiresAt <= p.reviewedAt || p.expiresAt - p.reviewedAt > 86400000 ||
      p.maximumL1AgeMs < 1000 || p.maximumL1AgeMs > 86400000 || p.maximumL2AgeMs < 1000 || p.maximumL2AgeMs > 86400000 ||
      !Array.isArray(p.contracts) || p.contracts.length !== 3 || !Array.isArray(p.authorityIds) || p.authorityIds.length !== 2 ||
      new Set(p.authorityIds).size !== 2 || p.authorityIds.some(x => !/^[a-zA-Z0-9_-]{1,64}$/.test(x)) ||
      config.providers.length !== 2 || config.providers.some((v, i) => v.authority !== p.authorityIds[i])) throw Error('Invalid acquisition policy.')
  const [primary, secondary, executor] = p.contracts
  if (p.contracts.some(v => v.chain.chainId !== sepolia.chainId || v.chain.genesisHash !== sepolia.genesisHash || v.topology.kind !== 'proxy') ||
      primary.target.toLowerCase() !== secondary.target.toLowerCase() ||
      primary.topology.kind !== 'proxy' || secondary.topology.kind !== 'proxy' ||
      primary.topology.implementationSlot === secondary.topology.implementationSlot ||
      primary.topology.authoritySlot !== secondary.topology.authoritySlot || primary.topology.authorityWord !== secondary.topology.authorityWord ||
      primary.topology.authorityWord.toLowerCase() !== `0x${'0'.repeat(24)}${executor.target.slice(2).toLowerCase()}`) throw Error('Incomplete settlement topology.')
  const peers = config.providers.map(v => ({ authority: v.authority, request: v.request.bind(v) }))
  const l2 = { authority: config.l2.authority, request: config.l2.request.bind(config.l2) }
  const now = config.now ?? Date.now, enabled = config.enabled
  return async (priorInput: Readonly<CheckpointReference>) => {
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 30000)
    let calls = 0
    try {
      const prior = structuredClone(priorInput), started = now()
      const fresh = () => { const at = now(); return Number.isSafeInteger(at) && at >= started && at >= p.reviewedAt && at < p.expiresAt }
      hash(prior.hash); hash(prior.l1Hash); number(prior.number); number(prior.l1Number)
      const registryAnchor = BLOCKCHAINS['genlayer-testnet'].settlementCheckpoint
      if (number(prior.number) < number(registryAnchor.height) ||
          (prior.number === registryAnchor.height && prior.hash !== registryAnchor.hash)) return null
      if (!fresh()) return null
      async function bounded<T>(fn: () => Promise<T>): Promise<T> {
        if (controller.signal.aborted) throw Error()
        return new Promise<T>((resolve, reject) => {
          const abort = () => reject(Error('Acquisition deadline exceeded.'))
          controller.signal.addEventListener('abort', abort, { once: true })
          Promise.resolve().then(fn).then(resolve, reject).finally(() => controller.signal.removeEventListener('abort', abort))
        })
      }
      const permitted = async () => fresh() && await bounded(enabled) === true && fresh() && !controller.signal.aborted
      if (!await permitted()) return null
      async function rpc(peer: QualifiedClaimRpc, method: string, params: unknown[]) {
        if (!methods.has(method) || ++calls > 96 || !fresh()) throw Error()
        const result = await bounded(() => peer.request(method, params, controller.signal))
        if (controller.signal.aborted || !fresh()) throw Error()
        const encoded = JSON.stringify(result)
        if (typeof encoded !== 'string' || encoded.length > 1048576 || Buffer.byteLength(encoded, 'utf8') > 1048576) throw Error()
        return JSON.parse(encoded) as unknown
      }
      const heads = await Promise.all(peers.map(async peer => {
        if (number(await rpc(peer, 'eth_chainId', [])) !== 11155111n || object(await rpc(peer, 'eth_getBlockByNumber', ['0x0', false])).hash !== sepolia.genesisHash) throw Error()
        return object(await rpc(peer, 'eth_getBlockByNumber', ['finalized', false]))
      }))
      const head = heads.map(v => number(v.number)).reduce((a, b) => a < b ? a : b)
      if (head < number(prior.l1Number)) return null
      const views = await Promise.all(peers.map(async peer => {
        const block = object(await rpc(peer, 'eth_getBlockByNumber', [hex(head), false])); hash(block.hash)
        if (number(block.number) !== head) throw Error()
        const stamp = number(block.timestamp) * 1000n, at = BigInt(now())
        if (stamp > at || at - stamp > BigInt(p.maximumL1AgeMs)) throw Error()
        const old = object(await rpc(peer, 'eth_getBlockByNumber', [prior.l1Number, false]))
        if (old.hash !== prior.l1Hash) throw Error()
        const reader: ProofReader = { providerId: peer.authority,
          chainId: async () => Number(number(await rpc(peer, 'eth_chainId', []))),
          block: async n => { const b = object(await rpc(peer, 'eth_getBlockByNumber', [hex(n), false])); return { hash: String(b.hash), timestamp: number(b.timestamp) } },
          code: async (a, n) => String(await rpc(peer, 'eth_getCode', [a, hex(n)])),
          storage: async (a, s, n) => String(await rpc(peer, 'eth_getStorageAt', [a, s, hex(n)])) }
        const assertion = await rpc(peer, 'eth_call', [{ to: primary.target, data: toFunctionSelector('latestConfirmed()') }, hex(head)])
        hash(assertion)
        return { block, reader, assertion }
      }))
      if (views[0].block.hash !== views[1].block.hash || views[0].assertion !== views[1].assertion) return null
      for (const expected of p.contracts) {
        const proof = await bounded(() => verifyContractProof({ ...expected, pinnedBlock: { number: head, hash: String(views[0].block.hash) }, maxBlockAgeMs: p.maximumL1AgeMs }, views.map(v => v.reader), now(), now))
        if (proof.status !== 'verified-observation') return null
      }
      let log: Record<string, unknown> | undefined, end = head, width = 64n
      for (let attempt = 0; attempt < 8 && !log; attempt++) {
        const start = end >= width - 1n ? end - width + 1n : 0n
        try {
          const result = await rpc(peers[0], 'eth_getLogs', [{ address: primary.target, topics: [toEventSelector(eventAbi[0]), views[0].assertion], fromBlock: hex(start), toBlock: hex(end) }])
          if (!Array.isArray(result) || result.length > 1) return null
          if (result.length) { log = object(result[0]); if (number(log.blockNumber) < start || number(log.blockNumber) > end) return null }
          if (start === 0n) break
          end = start - 1n
        } catch (error) {
          // Only explicit provider range-limit errors permit a narrower query.
          const detail = error as { code?: unknown; message?: unknown; status?: unknown }
          const message = typeof detail.message === 'string' ? detail.message : ''
          if (![35, -32005].includes(Number(detail.code)) || width <= 8n ||
              [403, 429].includes(Number(detail.status)) || /rate|quota|credit|auth|token/i.test(message) ||
              !/block.{0,20}range|range.{0,20}block|response.{0,20}size|too many blocks/i.test(message)) throw error
          width /= 2n
        }
      }
      if (!log) return null
      if (log.address !== primary.target || log.removed !== false) return null
      hash(log.transactionHash)
      const confirmations = await Promise.all(peers.map(async peer => {
        const receipt = object(await rpc(peer, 'eth_getTransactionReceipt', [log!.transactionHash]))
        const block = object(await rpc(peer, 'eth_getBlockByNumber', [receipt.blockNumber, false]))
        if (receipt.status !== '0x1' || receipt.transactionHash !== log!.transactionHash || receipt.blockHash !== block.hash ||
            receipt.blockNumber !== block.number || receipt.blockNumber !== log!.blockNumber || receipt.blockHash !== log!.blockHash || number(block.number) > head ||
            !Array.isArray(block.transactions) || block.transactions.length > 16384 || !block.transactions.includes(receipt.transactionHash) ||
            !Array.isArray(receipt.logs) || receipt.logs.length > 1024) throw Error()
        const matching = receipt.logs.filter(v => object(v).logIndex === log!.logIndex && object(v).address === primary.target && object(v).removed === false)
        if (matching.length !== 1) throw Error()
        const entry = object(matching[0]); if (entry.transactionHash !== receipt.transactionHash || entry.blockHash !== block.hash) throw Error()
        const decoded = decodeEventLog({ abi: eventAbi, topics: entry.topics as [Hex, ...Hex[]], data: entry.data as Hex, strict: true }).args
        if (decoded.assertionHash !== views[0].assertion || entry.data !== log!.data || JSON.stringify(entry.topics) !== JSON.stringify(log!.topics)) throw Error()
        return { transactionHash: receipt.transactionHash, number: block.number, hash: block.hash, logIndex: entry.logIndex, ...decoded }
      }))
      if (JSON.stringify(confirmations[0]) !== JSON.stringify(confirmations[1])) return null
      const confirmation = confirmations[0]
      if (number(await rpc(l2, 'eth_chainId', [])) !== BigInt(BLOCKCHAINS['genlayer-testnet'].chainId) ||
          object(await rpc(l2, 'eth_getBlockByNumber', ['0x0', false])).hash !== BLOCKCHAINS['genlayer-testnet'].genesisHash) return null
      const header = object(await rpc(l2, 'eth_getBlockByHash', [confirmation.blockHash, false]))
      if (hashExecutionHeader(header) !== confirmation.blockHash || header.hash !== confirmation.blockHash || header.extraData !== confirmation.sendRoot) return null
      const height = number(header.number), timestamp = number(header.timestamp) * 1000n
      if (height < number(prior.number) || (height === number(prior.number) && header.hash !== prior.hash) ||
          object(await rpc(l2, 'eth_getBlockByNumber', [prior.number, false])).hash !== prior.hash || timestamp > BigInt(now()) || BigInt(now()) - timestamp > BigInt(p.maximumL2AgeMs)) return null
      for (const peer of peers) if (object(await rpc(peer, 'eth_getBlockByNumber', [hex(head), false])).hash !== views[0].block.hash) return null
      if (!await permitted()) return null
      const finishedAt = now()
      if (!fresh() || controller.signal.aborted || !Number.isSafeInteger(finishedAt) || finishedAt < started || finishedAt >= p.expiresAt) return null
      const finished = BigInt(finishedAt)
      if (timestamp > finished || finished - timestamp > BigInt(p.maximumL2AgeMs) || views.some(v => {
        const time = number(v.block.timestamp) * 1000n
        return time > finished || finished - time > BigInt(p.maximumL1AgeMs)
      })) return null
      return { status: 'observed-candidate' as const, executionEnabled: false as const, checkedAt: finishedAt, calls,
        policyDigest: expectedDigest, header, confirmation,
        nextReference: { number: String(header.number), hash: String(header.hash), l1Number: hex(head), l1Hash: String(views[0].block.hash) } }
    } catch { return null } finally { controller.abort(); clearTimeout(timeout) }
  }
}
