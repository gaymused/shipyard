import { beforeAll, expect, it } from 'vitest'
import { createMPT, createMerkleProof } from '@ethereumjs/mpt'
import { bytesToHex, concatHex, hexToBytes, keccak256, sha256, toHex, toRlp, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { checkpointClaimReader, type CheckpointClaimPolicy } from '@/lib/faucets/checkpoint-canonical-reader'
import { managedFaucetPolicyDigest, type ManagedFaucetPolicy } from '@/lib/faucets/managed-claims'
import type { FaucetSigningRecord } from '@/lib/faucets/restricted-signer'
import { BLOCKCHAINS } from '@/lib/genlayer/networks'
import { hashExecutionHeader } from '@/lib/genlayer/rollup-header'

// Public, deterministic test fixture only. It is never funded or sent to a node.
const account = privateKeyToAccount(`0x${'11'.repeat(32)}`)
const recipient = `0x${'22'.repeat(20)}` as Hex
const h = (byte: string) => `0x${byte.repeat(32)}` as Hex
const emptyCode = keccak256('0x'), emptyStorage = keccak256(toRlp('0x'))
const integer = (value: bigint) => value === 0n ? '0x' as Hex : toHex(value)
const bloom = `0x${'00'.repeat(256)}` as Hex
const policy: ManagedFaucetPolicy = { id: 'synthetic-checkpoint', version: '1', chainId: 4221,
  genesisHash: BLOCKCHAINS['genlayer-testnet'].genesisHash, treasuryAddress: account.address,
  amountBaseUnits: '1000', dailyCapBaseUnits: '10000', aggregateCapBaseUnits: '10000',
  maxGasPerClaim: '21000', maxFeePerGasBaseUnits: '2', fixedRecipient: recipient }
let evidence: { headers: Record<string, unknown>[]; rawTransactions: Hex[]; receipts: Record<string, unknown>[]; accountProofs: unknown[] }
let checkpoint: CheckpointClaimPolicy, record: FaucetSigningRecord
function header(number: number, parentHash: Hex, stateRoot: Hex, transactionsRoot = h('33'), receiptsRoot = h('44'), transactions: Hex[] = []) {
  const result: Record<string, unknown> = { parentHash, sha3Uncles: h('55'), miner: `0x${'66'.repeat(20)}`, stateRoot,
    transactionsRoot, receiptsRoot, logsBloom: bloom, difficulty: '0x0', number: toHex(number), gasLimit: '0xf4240',
    gasUsed: '0x5208', timestamp: toHex(1000 + number), extraData: h('77'), mixHash: h('88'), nonce: `0x${'00'.repeat(8)}`,
    baseFeePerGas: '0x1', transactions }
  result.hash = hashExecutionHeader(result)
  return result
}
beforeAll(async () => {
  const raw = await account.signTransaction({ type: 'eip1559', chainId: 4221, nonce: 0, to: recipient,
    value: 1000n, gas: 21000n, maxFeePerGas: 2n, maxPriorityFeePerGas: 0n })
  const original = keccak256(raw)
  const trees = await Promise.all([createMPT({ useKeyHashing: true }), createMPT({ useKeyHashing: true })])
  const values = [[100000n, 0n], [78000n, 1000n]]
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    if (i === 0 && j === 1) continue // Real non-existence proof.
    await trees[i].put(hexToBytes(j ? recipient : account.address), hexToBytes(toRlp([
      integer(i === 1 && j === 0 ? 1n : 0n), integer(values[i][j]), emptyStorage, emptyCode,
    ])))
  }
  const txTrie = await createMPT({ useKeyHashing: false }), receiptTrie = await createMPT({ useKeyHashing: false })
  await txTrie.put(hexToBytes(toRlp('0x')), hexToBytes(raw))
  await receiptTrie.put(hexToBytes(toRlp('0x')), hexToBytes(concatHex(['0x02', toRlp(['0x01', '0x5208', bloom, []])])))
  const before = header(10, h('99'), bytesToHex(trees[0].root()))
  const after = header(11, before.hash as Hex, bytesToHex(trees[1].root()), bytesToHex(txTrie.root()), bytesToHex(receiptTrie.root()), [original])
  const anchor = header(12, after.hash as Hex, bytesToHex(trees[1].root()))
  const proofs = []
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const address = j ? recipient : account.address
    proofs.push({ number: i ? after.number : before.number, proof: { address,
      balance: toHex(values[i][j]), nonce: toHex(i === 1 && j === 0 ? 1 : 0),
      storageHash: emptyStorage, codeHash: emptyCode,
      accountProof: (await createMerkleProof(trees[i], hexToBytes(address))).map(node => bytesToHex(node)) } })
  }
  evidence = { headers: [anchor, after, before], rawTransactions: [raw], accountProofs: proofs,
    receipts: [{ type: '0x2', status: '0x1', transactionHash: original, blockHash: after.hash, blockNumber: after.number,
      transactionIndex: '0x0', cumulativeGasUsed: '0x5208', logsBloom: bloom, logs: [] }] }
  record = { stage: 'broadcast', raw, hash: original, intent: { reservation: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    policyDigest: managedFaucetPolicyDigest(policy), chainId: 4221, genesisHash: policy.genesisHash,
    sender: account.address, recipient, amountBaseUnits: '1000', nonce: 0, expiresAt: 1013000, maxGas: 21000n, maxFeePerGas: 2n } }
  checkpoint = { version: 1, chainId: 4221, genesisHash: policy.genesisHash,
    checkpoint: { number: String(anchor.number), hash: String(anchor.hash), stateRoot: String(anchor.stateRoot), sendRoot: String(anchor.extraData), timestamp: 1012000 },
    ethereum: { chainId: 11155111, genesisHash: '0x25a5cc106eea7138acab33231d7160d69cb777ee0c2c553fcddf5138993e6dd9',
      settlement: recipient, confirmationHash: h('aa'), confirmationBlockHash: h('bb'), assertionHash: h('cc'), authorityIds: ['synthetic-one', 'synthetic-two'] },
    settlement: { admin: recipient, primary: recipient, secondary: recipient, executorImplementation: recipient,
      runtimeHashes: [h('dd'), h('ee'), h('ff'), h('12')], identityCheckedAt: 1012000, governanceReview: 'synthetic-review' },
    qualifiedAt: 1012000, expiresAt: 1022000, reviewReference: 'synthetic-review', maximumDebitBaseUnits: '43000' }
})
function reader(p = checkpoint, now = () => 1013000) {
  const policyJson = JSON.stringify(p)
  return checkpointClaimReader({ policyJson, expectedPolicyDigest: sha256(toHex(policyJson)), managedPolicy: policy, maximumEvidenceAgeMs: 10000, now })
}
const context = () => ({ requestId: 'synthetic-request-001', record: structuredClone(record), evidenceJson: JSON.stringify(evidence) })
function reseal(value: typeof evidence) {
  for (let index = value.headers.length - 1; index >= 0; index--) {
    if (index < value.headers.length - 1) value.headers[index].parentHash = value.headers[index + 1].hash
    value.headers[index].hash = hashExecutionHeader(value.headers[index])
  }
  value.receipts.forEach(receipt => { receipt.blockHash = value.headers[1].hash })
  return { ...structuredClone(checkpoint), checkpoint: { ...checkpoint.checkpoint, hash: value.headers[0].hash as Hex } }
}
it('verifies a fully synthetic signed payout, account absence, receipt and anchored header ancestry', async () => {
  expect(await reader()(context())).toMatchObject({ finalizedAt: 1011000, observation: {
    transaction: { hash: record.hash, value: 1000n }, receipt: { gasUsed: 21000n, effectiveGasPrice: 1n },
    before: { senderBalance: 100000n, recipientBalance: 0n }, after: { senderBalance: 78000n, recipientBalance: 1000n },
  } })
})
it.each(['header', 'receipt', 'raw', 'proof', 'order', 'extra-proof', 'unknown-type', 'amount', 'sender', 'nonce', 'policy', 'raw-record'])(
  'rejects altered %s evidence or journal binding', async kind => {
    const c = context(), e = JSON.parse(c.evidenceJson)
    if (kind === 'header') e.headers[1].stateRoot = h('aa')
    if (kind === 'receipt') e.receipts[0].status = '0x0'
    if (kind === 'raw') e.rawTransactions[0] += '00'
    if (kind === 'proof') e.accountProofs[0].proof.accountProof[0] = '0x01'
    if (kind === 'order') e.headers.reverse()
    if (kind === 'extra-proof') e.accountProofs.push(e.accountProofs[0])
    if (kind === 'unknown-type') e.receipts[0].type = '0x1'
    if (kind === 'amount') c.record.intent.amountBaseUnits = '999'
    if (kind === 'sender') c.record.intent.sender = recipient
    if (kind === 'nonce') c.record.intent.nonce = 1
    if (kind === 'policy') c.record.intent.policyDigest = h('aa')
    if (kind === 'raw-record') c.record.raw = '0x02'
    c.evidenceJson = JSON.stringify(e)
    expect(await reader()(c)).toBeNull()
  })
it('rejects changed expected policy digest and cross-chain policies', () => {
  expect(() => checkpointClaimReader({ policyJson: JSON.stringify(checkpoint), expectedPolicyDigest: h('aa'), managedPolicy: policy, maximumEvidenceAgeMs: 10000 })).toThrow()
  expect(() => reader({ ...checkpoint, chainId: 42424242 })).toThrow()
})
it('rejects expired, backwards or newly stale evidence after asynchronous verification', async () => {
  for (const end of [1012999, 1022000, 1023000]) {
    let calls = 0
    expect(await reader(checkpoint, () => ++calls === 1 ? 1013000 : end)(context())).toBeNull()
  }
})
it('rejects insufficient worst-case debit authorization', async () => {
  expect(await reader({ ...checkpoint, maximumDebitBaseUnits: '22000' })(context())).toBeNull()
})
it.each(['priority', 'access-list'] as const)('rejects self-consistent %s transactions even when their trie is anchored', async kind => {
  const value = structuredClone(evidence), c = context()
  const raw = await account.signTransaction({ type: 'eip1559', chainId: 4221, nonce: 0, to: recipient,
    value: 1000n, gas: 21000n, maxFeePerGas: 2n, maxPriorityFeePerGas: kind === 'priority' ? 1n : 0n,
    ...(kind === 'access-list' ? { accessList: [{ address: recipient, storageKeys: [] }] } : {}) })
  const hash = keccak256(raw), trie = await createMPT({ useKeyHashing: false })
  await trie.put(hexToBytes(toRlp('0x')), hexToBytes(raw))
  value.rawTransactions = [raw]; value.headers[1].transactions = [hash]
  value.headers[1].transactionsRoot = bytesToHex(trie.root()); value.receipts[0].transactionHash = hash
  c.record.hash = hash; c.record.raw = raw
  const p = reseal(value)
  expect(await reader(p)({ ...c, evidenceJson: JSON.stringify(value) })).toBeNull()
})
it('rejects a self-consistent contract sender account proof rather than treating it as an EOA', async () => {
  const value = structuredClone(evidence), trie = await createMPT({ useKeyHashing: true })
  const code = h('ab')
  for (const [address, nonce, balance, codeHash] of [
    [account.address, 1n, 78000n, code], [recipient, 0n, 1000n, emptyCode],
  ] as const) await trie.put(hexToBytes(address), hexToBytes(toRlp([integer(nonce), integer(balance), emptyStorage, codeHash])))
  value.headers[1].stateRoot = bytesToHex(trie.root())
  for (let index = 2; index < 4; index++) {
    const entry = value.accountProofs[index] as { proof: { address: Hex; accountProof: Hex[]; codeHash: Hex } }
    entry.proof.accountProof = (await createMerkleProof(trie, hexToBytes(entry.proof.address))).map(node => bytesToHex(node))
    if (index === 2) entry.proof.codeHash = code
  }
  expect(await reader(reseal(value))({ ...context(), evidenceJson: JSON.stringify(value) })).toBeNull()
})
it('does not turn a committed reverted outcome into successful or failed journal reconciliation', async () => {
  const value = structuredClone(evidence), trie = await createMPT({ useKeyHashing: false })
  value.receipts[0].status = '0x0'
  await trie.put(hexToBytes(toRlp('0x')), hexToBytes(concatHex(['0x02', toRlp(['0x', '0x5208', bloom, []])])))
  value.headers[1].receiptsRoot = bytesToHex(trie.root())
  expect(await reader(reseal(value))({ ...context(), evidenceJson: JSON.stringify(value) })).toBeNull()
})
it('snapshots the caller record, request identity and separately configured managed policy', async () => {
  const configured = structuredClone(policy), policyJson = JSON.stringify(checkpoint)
  const read = checkpointClaimReader({ policyJson, expectedPolicyDigest: sha256(toHex(policyJson)), managedPolicy: configured,
    maximumEvidenceAgeMs: 10000, now: () => 1013000 })
  configured.amountBaseUnits = '1'
  const input = context(), pending = read(input)
  input.record.intent.recipient = account.address
  input.requestId = 'invalid'
  expect(await pending).not.toBeNull()
})
it('rejects oversized evidence and missing or excessively long header paths', async () => {
  expect(await reader()({ ...context(), evidenceJson: ' '.repeat(2 * 1024 * 1024 + 1) })).toBeNull()
  for (const headers of [[], Array(513).fill(evidence.headers[0])]) {
    expect(await reader()({ ...context(), evidenceJson: JSON.stringify({ ...evidence, headers }) })).toBeNull()
  }
})
