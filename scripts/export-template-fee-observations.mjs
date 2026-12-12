import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { keccak256, toHex } from 'viem'

// Read-only: re-read finalized receipts for previously submitted qualification
// transactions. This script never signs, broadcasts, or guesses missing fees.
const output = '.qualification/template-fee-observations.json'
const deployments = JSON.parse(
  readFileSync('.qualification/template-executions.json', 'utf8')
).observations
const methodLedger = existsSync('.qualification/template-methods.json')
  ? JSON.parse(readFileSync('.qualification/template-methods.json', 'utf8'))
  : { deployments: {}, cases: {} }
const candidates = [
  ...deployments.map((item) => ({ ...item, kind: 'deploy' })),
  ...Object.entries(methodLedger.deployments).map(([key, item]) => ({
    ...item,
    id: key.split(':')[0],
    kind: 'deploy'
  })),
  ...Object.entries(methodLedger.cases)
    .filter(([, item]) => item.checked)
    .map(([key, item]) => ({ ...item, id: key.split(':')[0], caseId: key, kind: 'method' }))
]
const observations = []
const excludedHistorical = []
const seen = new Set()
const quantity = (value) =>
  typeof value === 'string' && /^\d{1,78}$/.test(value) && BigInt(value) < 2n ** 256n
const retained = existsSync(output) ? JSON.parse(readFileSync(output, 'utf8')) : null
const retainedByHash = new Map(
  (retained?.network === 'studionet' ? retained.observations : []).map((item) => [
    item.transactionId,
    item
  ])
)
function save(complete = false) {
  writeFileSync(
    output,
    JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        complete,
        network: 'studionet',
        chainId: 61999,
        collector: 'genlayer-test==0.30.2',
        scope: 'observed submitted branches only; not complete fee coverage',
        excludedHistorical,
        observations
      },
      null,
      2
    )
  )
}
for (const item of candidates) {
  const transaction = item.transaction
  if (!transaction || !['finalized', 'failed'].includes(transaction.phase)) continue
  if (!/^[a-z0-9-]+$/.test(item.id) || !/^0x[0-9a-f]{64}$/i.test(transaction.hash))
    throw new Error('Invalid qualification identity.')
  if (seen.has(transaction.hash)) continue
  seen.add(transaction.hash)
  const source = readFileSync(`contracts/examples/${item.id}.py`, 'utf8')
  const sha = '0x' + createHash('sha256').update(source).digest('hex')
  if (sha !== item.sourceHash) {
    excludedHistorical.push({
      id: item.id,
      sourceHash: item.sourceHash,
      transactionId: transaction.hash,
      reason:
        'Historical source differs from the current canonical source; its fees cannot profile this revision.'
    })
    continue
  }
  const previous = retainedByHash.get(transaction.hash)
  if (
    previous?.sourceSha256 === sha &&
    previous.receipt?.hash?.toLowerCase() === transaction.hash.toLowerCase() &&
    previous.receipt?.status === 'FINALIZED' &&
    previous.address?.toLowerCase() === transaction.contractAddress?.toLowerCase() &&
    previous.kind === item.kind &&
    previous.method === transaction.method
  ) {
    const consumed = previous.receipt.fees?.consumed,
      distribution = previous.receipt.fees?.distribution
    if (
      [
        consumed?.executionConsumed,
        consumed?.messageFeesConsumed,
        distribution?.leaderTimeunitsAllocation,
        distribution?.validatorTimeunitsAllocation
      ].every(quantity)
    ) {
      observations.push(previous)
      continue
    }
  }
  const response = await fetch('https://studio.genlayer.com/api', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_getTransactionByHash',
      params: [transaction.hash]
    })
  })
  if (!response.ok)
    throw new Error(
      `Receipt observation returned HTTP ${response.status}. Retained transactions must not be resubmitted.`
    )
  const reader = response.body.getReader()
  const chunks = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 2_097_152) throw new Error('Receipt observation exceeded 2 MiB.')
      chunks.push(value)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  const raw = JSON.parse(Buffer.concat(chunks).toString('utf8')).result
  if (
    !raw ||
    raw.hash?.toLowerCase() !== transaction.hash.toLowerCase() ||
    raw.status !== 'FINALIZED'
  )
    throw new Error('The receipt did not establish the requested finalized identity.')
  const fees = raw.fees,
    consumed = fees?.consumed,
    distribution = fees?.distribution
  for (const [name, value] of Object.entries({
    executionConsumed: consumed?.executionConsumed,
    messageFeesConsumed: consumed?.messageFeesConsumed,
    leaderTimeunitsAllocation: distribution?.leaderTimeunitsAllocation,
    validatorTimeunitsAllocation: distribution?.validatorTimeunitsAllocation
  }))
    if (!quantity(value)) throw new Error(`Missing or unsupported measured fee field: ${name}`)
  if (
    item.kind === 'method' &&
    raw.to_address?.toLowerCase() !== transaction.contractAddress.toLowerCase()
  )
    throw new Error('The write receipt target changed.')
  observations.push({
    id: item.id,
    kind: item.kind,
    caseId: item.caseId,
    method: transaction.method,
    sourceSha256: sha,
    sourceKeccak: keccak256(toHex(source)),
    transactionId: transaction.hash,
    address: transaction.contractAddress,
    receipt: {
      hash: raw.hash,
      status: raw.status,
      txExecutionResultName: raw.txExecutionResultName,
      fees
    }
  })
  save()
  console.log(
    JSON.stringify({
      template: item.id,
      kind: item.kind,
      method: item.transaction.method,
      observed: observations.length
    })
  )
  await new Promise((resolve) => setTimeout(resolve, 2500))
}
if (!observations.length) throw new Error('No finalized fee observations were available.')
save(true)
