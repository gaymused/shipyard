import 'server-only'
import { createMPT, verifyMPTWithMerkleProof } from '@ethereumjs/mpt'
import { bytesToHex, concatHex, fromRlp, hexToBytes, isAddress, keccak256, parseTransaction, recoverTransactionAddress, sha256, toHex, toRlp, type Hex } from 'viem'
import { BLOCKCHAINS } from '@/lib/genlayer/networks'
import { hashExecutionHeader } from '@/lib/genlayer/rollup-header'
import { verifyNativeClaimReceipt, type NativeClaimObservation } from './native-claim-receipt'
import type { ManagedFaucetPolicy } from './managed-claims'
import type { FaucetSigningRecord } from './restricted-signer'
import type { PublicClaimCanonicalReceipt } from './public-settlement'

/** Private server configuration, independently qualified out of band. A digest
 * detects configuration drift; it does not authenticate the authority creating
 * the policy. Never accept this policy or its expected digest from a request.
 * A fresh independent authority observer must invalidate/reissue this policy
 * after any settlement change. This verifier cannot observe subsequent upgrades.
 * No Intelligent Contract runtime assumption is needed for native EVM claims. */
export interface CheckpointClaimPolicy {
  version: 1
  chainId: number
  genesisHash: string
  checkpoint: { number: string; hash: string; stateRoot: string; sendRoot: string; timestamp: number }
  ethereum: { chainId: 11155111; genesisHash: string; settlement: string; confirmationHash: string; confirmationBlockHash: string; assertionHash: string; authorityIds: [string, string] }
  settlement: { admin: string; primary: string; secondary: string; executorImplementation: string; runtimeHashes: [string, string, string, string]; identityCheckedAt: number; governanceReview: string }
  qualifiedAt: number
  expiresAt: number
  reviewReference: string
  maximumDebitBaseUnits: string
}
const chain = BLOCKCHAINS['genlayer-testnet']
const MAX_EVIDENCE = 2 * 1024 * 1024, MAX_HEADERS = 512, MAX_TRANSACTIONS = 64
const HASH = /^0x[0-9a-f]{64}$/, QUANTITY = /^0x(?:0|[1-9a-f][0-9a-f]{0,63})$/
function object(v: unknown): Record<string, unknown> { if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error(); return v as Record<string, unknown> }
function hash(v: unknown): asserts v is Hex { if (typeof v !== 'string' || !HASH.test(v) || /^0x0+$/.test(v)) throw Error() }
function bytes(v: unknown, max: number): Hex { if (typeof v !== 'string' || !/^0x(?:[0-9a-f]{2})*$/.test(v) || v.length > 2 + max * 2) throw Error(); return v as Hex }
function quantity(v: unknown): bigint { if (typeof v !== 'string' || !QUANTITY.test(v)) throw Error(); return BigInt(v) }
function integer(v: unknown): number { const n = quantity(v); if (n > BigInt(Number.MAX_SAFE_INTEGER)) throw Error(); return Number(n) }
function decimal(v: unknown): bigint { if (typeof v !== 'string' || !/^(0|[1-9][0-9]{0,77})$/.test(v) || BigInt(v) >= 2n ** 256n) throw Error(); return BigInt(v) }
function address(v: unknown): string { if (typeof v !== 'string' || !isAddress(v) || /^0x0{40}$/i.test(v)) throw Error(); return v.toLowerCase() }
function array(v: unknown, max: number) { if (!Array.isArray(v) || v.length > max) throw Error(); return v }
function rlpInteger(v: bigint): Hex { return v === 0n ? '0x' : toHex(v) }
function instant(v: unknown): number { if (!Number.isSafeInteger(v) || (v as number) < 0) throw Error(); return v as number }

/** Internal, read-only evidence verifier. It does not acquire or qualify an L1
 * checkpoint, create sessions, sign, broadcast, modify journals or enable a
 * public payout route. Existing two-operator RPC settlement remains unchanged.
 * Only the two receipt formats actually qualified here are supported. Successful
 * zero-priority, empty-access-list native EOA transfers only: unsupported or
 * reverted outcomes stay unresolved; this reader never unlocks their journal. */
export function checkpointClaimReader(configuration: {
  policyJson: string
  expectedPolicyDigest: Hex
  managedPolicy: ManagedFaucetPolicy
  maximumEvidenceAgeMs: number
  now?: () => number
}) {
  if (typeof configuration.policyJson !== 'string' || configuration.policyJson.length > 16384 ||
      sha256(toHex(configuration.policyJson)) !== configuration.expectedPolicyDigest) throw Error('Reviewed checkpoint policy required.')
  const p = JSON.parse(configuration.policyJson) as CheckpointClaimPolicy
  const managed = structuredClone(configuration.managedPolicy), now = configuration.now ?? Date.now
  const maximumAge = configuration.maximumEvidenceAgeMs
  if (!Number.isSafeInteger(maximumAge) || maximumAge < 1000 || maximumAge > 86400000 ||
      p.version !== 1 || p.chainId !== chain.chainId || p.genesisHash !== chain.genesisHash ||
      managed.chainId !== chain.chainId || managed.genesisHash !== chain.genesisHash ||
      p.ethereum.chainId !== 11155111 || p.ethereum.genesisHash !== '0x25a5cc106eea7138acab33231d7160d69cb777ee0c2c553fcddf5138993e6dd9') throw Error('Qualified testnet checkpoint required.')
  for (const h of [p.checkpoint.hash, p.checkpoint.stateRoot, p.checkpoint.sendRoot, p.ethereum.confirmationHash, p.ethereum.confirmationBlockHash, p.ethereum.assertionHash,
    ...array(p.settlement.runtimeHashes, 4)]) hash(h)
  if (p.settlement.runtimeHashes.length !== 4) throw Error()
  for (const a of [p.ethereum.settlement, p.settlement.admin, p.settlement.primary, p.settlement.secondary, p.settlement.executorImplementation]) address(a)
  const authorities = array(p.ethereum.authorityIds, 2)
  if (authorities.length !== 2 || new Set(authorities).size !== 2 || authorities.some(v => typeof v !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(v)) ||
      !/^[a-zA-Z0-9_./:-]{8,256}$/.test(p.reviewReference) || !/^[a-zA-Z0-9_./:-]{8,256}$/.test(p.settlement.governanceReview)) throw Error()
  const anchorHeight = quantity(p.checkpoint.number), anchorTime = instant(p.checkpoint.timestamp)
  const qualifiedAt = instant(p.qualifiedAt), identityAt = instant(p.settlement.identityCheckedAt), expiry = instant(p.expiresAt)
  const maxDebit = decimal(p.maximumDebitBaseUnits)
  if (anchorHeight === 0n || maxDebit === 0n || anchorTime > qualifiedAt || identityAt > qualifiedAt || expiry <= qualifiedAt || expiry - qualifiedAt > maximumAge) throw Error()
  function fresh(at: number) { return Number.isSafeInteger(at) && at >= qualifiedAt && at < expiry && at - anchorTime <= maximumAge && at - identityAt <= maximumAge }

  return async (context: { requestId: string; record: FaucetSigningRecord; evidenceJson: string }): Promise<PublicClaimCanonicalReceipt | null> => {
    try {
      const at = now()
      const requestId = context.requestId, evidenceJson = context.evidenceJson
      if (!fresh(at) || typeof evidenceJson !== 'string' || evidenceJson.length > MAX_EVIDENCE ||
          Buffer.byteLength(evidenceJson, 'utf8') > MAX_EVIDENCE || !/^[a-zA-Z0-9_-]{16,128}$/.test(requestId)) return null
      const evidence = object(JSON.parse(evidenceJson))
      const record = structuredClone(context.record), intent = record.intent
      hash(record.hash)
      if (!['broadcast', 'broadcasting', 'unknown'].includes(record.stage) || intent.chainId !== chain.chainId || intent.genesisHash !== chain.genesisHash ||
          typeof intent.maxGas !== 'bigint' || intent.maxGas < 21000n || intent.maxGas > 100000n ||
          typeof intent.maxFeePerGas !== 'bigint' || intent.maxFeePerGas <= 0n || intent.maxFeePerGas > 1000000000000n ||
          !Number.isSafeInteger(intent.nonce) || intent.nonce < 0) return null
      const headers = array(evidence.headers, MAX_HEADERS)
      if (headers.length < 2) return null
      let expectedHash: string = p.checkpoint.hash, expectedHeight = anchorHeight
      const parsed = headers.map(value => {
        const header = object(value)
        if (hashExecutionHeader(header) !== expectedHash || header.hash !== expectedHash || quantity(header.number) !== expectedHeight) throw Error()
        hash(header.parentHash); expectedHash = header.parentHash; expectedHeight--
        return header
      })
      const anchor = parsed[0], after = parsed.at(-2)!, before = parsed.at(-1)!
      if (anchor.stateRoot !== p.checkpoint.stateRoot || anchor.extraData !== p.checkpoint.sendRoot ||
          integer(anchor.timestamp) * 1000 !== anchorTime || quantity(after.number) !== quantity(before.number) + 1n ||
          after.parentHash !== before.hash) return null
      const payoutTime = integer(after.timestamp) * 1000
      if (!Number.isSafeInteger(payoutTime) || payoutTime > anchorTime || payoutTime > at) return null
      const txHashes = array(after.transactions, MAX_TRANSACTIONS)
      if (!txHashes.length || txHashes.some(v => { hash(v); return false })) return null
      const rawTransactions = array(evidence.rawTransactions, MAX_TRANSACTIONS), receipts = array(evidence.receipts, MAX_TRANSACTIONS)
      if (rawTransactions.length !== txHashes.length || receipts.length !== txHashes.length) return null
      const payoutIndex = txHashes.indexOf(record.hash)
      if (payoutIndex < 0 || txHashes.filter(v => v === record.hash).length !== 1) return null
      const txTrie = await createMPT({ useKeyHashing: false }), receiptTrie = await createMPT({ useKeyHashing: false })
      const normalizedReceipts: Record<string, unknown>[] = []
      for (let index = 0; index < txHashes.length; index++) {
        const raw = bytes(rawTransactions[index], 65536), receipt = object(receipts[index])
        if (keccak256(raw) !== txHashes[index] || receipt.transactionHash !== txHashes[index] ||
            receipt.blockHash !== after.hash || quantity(receipt.blockNumber) !== quantity(after.number) ||
            integer(receipt.transactionIndex) !== index || !['0x2', '0x6a'].includes(String(receipt.type)) ||
            !['0x0', '0x1'].includes(String(receipt.status))) return null
        const logs = array(receipt.logs, 64)
        const encodedLogs = logs.map(value => {
          const log = object(value), topics = array(log.topics, 4)
          const logAddress = address(log.address)
          for (const topic of topics) { if (typeof topic !== 'string' || !HASH.test(topic)) throw Error() }
          return [logAddress as Hex, topics as Hex[], bytes(log.data, 16384)]
        })
        const bloom = bytes(receipt.logsBloom, 256)
        if (bloom.length !== 514) return null
        const encoded = concatHex([receipt.type === '0x2' ? '0x02' : '0x6a',
          toRlp([rlpInteger(quantity(receipt.status)), rlpInteger(quantity(receipt.cumulativeGasUsed)), bloom, encodedLogs])])
        const key = hexToBytes(toRlp(rlpInteger(BigInt(index))))
        await txTrie.put(key, hexToBytes(raw)); await receiptTrie.put(key, hexToBytes(encoded))
        normalizedReceipts.push(receipt)
      }
      if (bytesToHex(txTrie.root()) !== after.transactionsRoot || bytesToHex(receiptTrie.root()) !== after.receiptsRoot) return null
      const raw = rawTransactions[payoutIndex] as Hex
      if (record.raw !== undefined && record.raw !== raw) return null
      const tx = parseTransaction(raw)
      if (!raw.startsWith('0x02')) return null
      const payload = `0x${raw.slice(4)}` as Hex, fields = fromRlp(payload)
      if (!Array.isArray(fields) || fields.length !== 12 ||
          fields.some((field, index) => index !== 8 && typeof field !== 'string') ||
          !Array.isArray(fields[8]) || fields[8].length !== 0 || fields[7] !== '0x' || toRlp(fields) !== payload) return null
      if (tx.type !== 'eip1559' || tx.chainId !== chain.chainId || !tx.to || tx.to.toLowerCase() !== address(intent.recipient) ||
          tx.value !== decimal(intent.amountBaseUnits) || (tx.data ?? '0x') !== '0x' || tx.nonce !== intent.nonce ||
          tx.gas !== intent.maxGas || tx.maxFeePerGas !== intent.maxFeePerGas || (tx.maxPriorityFeePerGas ?? 0n) !== 0n ||
          tx.value + tx.gas * tx.maxFeePerGas > maxDebit ||
          (await recoverTransactionAddress({ serializedTransaction: raw as `0x02${string}` })).toLowerCase() !== address(intent.sender)) return null
      const proofEntries = array(evidence.accountProofs, 4)
      if (proofEntries.length !== 4) return null
      const accounts: { balance: bigint; nonce: number }[] = []
      for (let index = 0; index < 4; index++) {
        const header = index < 2 ? before : after, accountAddress = index % 2 === 0 ? address(intent.sender) : address(intent.recipient)
        const entry = object(proofEntries[index]), proof = object(entry.proof)
        if (entry.number !== header.number || address(proof.address) !== accountAddress) return null
        const nodes = array(proof.accountProof, 64)
        if (!nodes.length) return null
        const encodedNodes = nodes.map(v => hexToBytes(bytes(v, 16384)))
        const trie = await createMPT({ useKeyHashing: true })
        const leaf = await verifyMPTWithMerkleProof(trie, hexToBytes(header.stateRoot as Hex), hexToBytes(accountAddress as Hex), encodedNodes)
        let balance = 0n, nonce = 0
        if (leaf !== null) {
          const values = fromRlp(bytesToHex(leaf), 'hex')
          if (!Array.isArray(values) || values.length !== 4 || values.some(v => typeof v !== 'string')) return null
          const n = (value: unknown) => { const h = bytes(value, 32); if (h !== '0x' && h.startsWith('0x00')) throw Error(); return h === '0x' ? 0n : BigInt(h) }
          balance = n(values[1]); const count = n(values[0])
          if (count > BigInt(Number.MAX_SAFE_INTEGER) || values[2] !== proof.storageHash || values[3] !== proof.codeHash ||
              values[3] !== '0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470') return null
          nonce = Number(count)
        }
        if (balance !== quantity(proof.balance) || nonce !== integer(proof.nonce)) return null
        accounts.push({ balance, nonce })
      }
      const receipt = normalizedReceipts[payoutIndex]
      if (quantity(receipt.status) !== 1n || array(receipt.logs, 64).length || accounts[0].nonce !== intent.nonce ||
          accounts[2].nonce !== intent.nonce + 1) return null
      const previousGas = payoutIndex ? quantity(normalizedReceipts[payoutIndex - 1].cumulativeGasUsed) : 0n
      const gasUsed = quantity(receipt.cumulativeGasUsed) - previousGas
      if (gasUsed < 21000n || gasUsed > tx.gas) return null
      // Derive the actual fee from proven account debits, not uncommitted RPC
      // effectiveGasPrice. Ambiguous same-block balance changes fail closed.
      const debit = accounts[0].balance - accounts[2].balance, fee = debit - tx.value
      if (fee < 0n || debit > maxDebit || fee % gasUsed !== 0n ||
          fee / gasUsed > tx.maxFeePerGas || fee !== gasUsed * quantity(after.baseFeePerGas)) return null
      const observation: NativeClaimObservation = {
        chainId: chain.chainId, genesisHash: chain.genesisHash,
        transaction: { hash: record.hash, from: intent.sender, to: intent.recipient, nonce: tx.nonce, value: tx.value,
          input: '0x', chainId: chain.chainId, type: 'eip1559', gas: tx.gas, maxFeePerGas: tx.maxFeePerGas, blockHash: after.hash as string, blockNumber: quantity(after.number) },
        receipt: { transactionHash: record.hash, from: intent.sender, to: intent.recipient, blockHash: after.hash as string,
          blockNumber: quantity(after.number), status: 'success', gasUsed, effectiveGasPrice: fee / gasUsed, contractAddress: null, logs: [] },
        before: { height: quantity(before.number), hash: before.hash as string, senderBalance: accounts[0].balance, recipientBalance: accounts[1].balance, senderNonce: accounts[0].nonce },
        after: { height: quantity(after.number), hash: after.hash as string, parentHash: after.parentHash as string, transactionHashes: txHashes as string[],
          senderBalance: accounts[2].balance, recipientBalance: accounts[3].balance, senderNonce: accounts[2].nonce },
        finalizedHeight: anchorHeight, canonicalBlockHash: after.hash as string,
      }
      const completedAt = now()
      if (completedAt < at || !fresh(completedAt) ||
          !verifyNativeClaimReceipt(managed, { requestId, recipient: intent.recipient }, intent, record.hash, observation)) return null
      return { observation, finalizedAt: payoutTime }
    } catch { return null }
  }
}

