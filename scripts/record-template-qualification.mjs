import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { keccak256, toHex } from 'viem'

const observations = JSON.parse(readFileSync('.qualification/template-runtime.json', 'utf8'))
const behavior = readFileSync('.qualification/template-behavior.log', 'utf8')
const behaviorCount = Number(behavior.match(/Ran (\d+) tests/)?.[1] ?? 0)
if (behaviorCount < 21 || !/^OK\r?$/m.test(behavior))
  throw new Error('The recorded mock behavior checks have not passed.')
const behaviorSources = JSON.parse(
  behavior.match(/^SHIPYARD_BEHAVIOR_SOURCE_SHA256=(.+)$/m)?.[1] ?? '{}'
)
const entries = {}
const feeCoverage = existsSync('.qualification/template-fee-profiles/coverage.json')
  ? JSON.parse(readFileSync('.qualification/template-fee-profiles/coverage.json', 'utf8'))
  : null
const feeReceipts = existsSync('.qualification/template-fee-observations.json')
  ? JSON.parse(readFileSync('.qualification/template-fee-observations.json', 'utf8'))
  : null
const executions = existsSync('.qualification/template-executions.json')
  ? JSON.parse(readFileSync('.qualification/template-executions.json', 'utf8')).observations
  : []
const previewExecutions = existsSync('.qualification/template-executions-studio-dev.json')
  ? JSON.parse(readFileSync('.qualification/template-executions-studio-dev.json', 'utf8'))
      .observations
  : []
let methodCases = {}
let previewMethodCases = {}
if (existsSync('.qualification/template-methods-studio-dev.json')) {
  const ledger = JSON.parse(readFileSync('.qualification/template-methods-studio-dev.json', 'utf8'))
  previewExecutions.push(
    ...Object.entries(ledger.deployments).map(([key, item]) => ({ ...item, id: key.split(':')[0] }))
  )
  previewMethodCases = ledger.cases
}
if (existsSync('.qualification/template-methods.json')) {
  const ledger = JSON.parse(readFileSync('.qualification/template-methods.json', 'utf8'))
  executions.push(
    ...Object.entries(ledger.deployments).map(([key, item]) => ({ ...item, id: key.split(':')[0] }))
  )
  methodCases = ledger.cases
}
for (const item of observations) {
  if (!/^[a-z0-9-]+$/.test(item.template) || !['studionet', 'studio-dev'].includes(item.network))
    throw new Error('Unknown qualification identity.')
  const source = readFileSync(`contracts/examples/${item.template}.py`, 'utf8')
  if (item.sourceHash !== keccak256(toHex(source)))
    throw new Error(`Stale runtime observation: ${item.template}`)
  const sourceHash = `0x${createHash('sha256').update(source, 'utf8').digest('hex')}`
  if (behaviorSources[item.template] !== sourceHash)
    throw new Error(`Stale host-mock observation: ${item.template}`)
  entries[item.template] ??= {
    sourceHash,
    runner: source.match(/py-genlayer:([^"\s}]+)/)?.[1],
    runtimeSchema: {},
    mockBehavior: 'passed-targeted-checks',
    vmBehavior: 'not-qualified',
    feeProfile: 'not-measured',
    independentReview: 'not-performed'
  }
  entries[item.template].runtimeSchema[item.network] = {
    status: item.status,
    checkedAt: item.checkedAt
  }
  const executed = executions.find(
    (entry) =>
      entry.id === item.template &&
      entry.sourceHash === sourceHash &&
      entry.transaction?.successful &&
      entry.transaction.consensusOutcome === 'accepted' &&
      entry.transaction.phase === 'finalized'
  )
  if (executed)
    entries[item.template].vmConstructor = {
      network: 'studionet',
      status: 'successful-finalized',
      transactionId: executed.transaction.hash,
      address: executed.transaction.contractAddress,
      checkedAt: new Date(executed.transaction.updatedAt).toISOString()
    }
  if (executed)
    entries[item.template].vmConstructors = {
      ...entries[item.template].vmConstructors,
      studionet: entries[item.template].vmConstructor
    }
  const preview = previewExecutions.find(
    (entry) =>
      entry.id === item.template &&
      entry.sourceHash === sourceHash &&
      entry.transaction?.networkId === 'studio-dev' &&
      entry.transaction.successful &&
      entry.transaction.consensusOutcome === 'accepted' &&
      entry.transaction.phase === 'finalized'
  )
  if (preview)
    entries[item.template].vmConstructors = {
      ...entries[item.template].vmConstructors,
      'studio-dev': {
        network: 'studio-dev',
        status: 'successful-finalized',
        transactionId: preview.transaction.hash,
        address: preview.transaction.contractAddress,
        checkedAt: new Date(preview.transaction.updatedAt).toISOString()
      }
    }
  const methods = Object.entries(methodCases).filter(
    ([key, entry]) =>
      key.split(':')[0] === item.template &&
      entry.sourceHash === sourceHash &&
      entry.checked &&
      entry.transaction &&
      ['finalized', 'failed'].includes(entry.transaction.phase)
  )
  if (methods.length)
    entries[item.template].vmMethods = {
      network: 'studionet',
      scope:
        'Selected scenarios only; complete branch coverage, evidence security, and fees remain unqualified.',
      scenarios: methods.map(([key, entry]) => ({
        id: key.split(':')[1],
        method: entry.transaction.method,
        successful: entry.transaction.successful,
        transactionId: entry.transaction.hash,
        address: entry.transaction.contractAddress,
        checkedAt: new Date(entry.transaction.updatedAt).toISOString()
      }))
    }
  if (methods.length)
    entries[item.template].vmMethodsByNetwork = {
      ...entries[item.template].vmMethodsByNetwork,
      studionet: entries[item.template].vmMethods
    }
  const previewMethods = Object.entries(previewMethodCases).filter(
    ([key, entry]) =>
      key.split(':')[0] === item.template &&
      entry.sourceHash === sourceHash &&
      entry.checked &&
      entry.transaction?.networkId === 'studio-dev' &&
      ['finalized', 'failed'].includes(entry.transaction.phase)
  )
  if (previewMethods.length)
    entries[item.template].vmMethodsByNetwork = {
      ...entries[item.template].vmMethodsByNetwork,
      'studio-dev': {
        network: 'studio-dev',
        scope:
          'Selected scenarios only; complete branch coverage, evidence security, and fees remain unqualified.',
        scenarios: previewMethods.map(([key, entry]) => ({
          id: key.split(':')[1],
          method: entry.transaction.method,
          successful: entry.transaction.successful,
          transactionId: entry.transaction.hash,
          address: entry.transaction.contractAddress,
          checkedAt: new Date(entry.transaction.updatedAt).toISOString()
        }))
      }
    }
}
if (
  Object.keys(entries).length !== 20 ||
  Object.values(entries).some((item) => Object.keys(item.runtimeSchema).length !== 2)
)
  throw new Error('The twenty-example runtime matrix is incomplete.')
for (const [id, entry] of Object.entries(entries)) {
  if (entry.vmMethods && entry.vmMethodsByNetwork?.['studio-dev'])
    entry.vmBehavior = 'selected-live-scenarios-passed'
  if (!feeCoverage || !feeReceipts) continue
  const identity = feeCoverage.sourceIdentities?.[id]
  if (
    identity?.sourceSha256 !== entry.sourceHash ||
    feeReceipts.network !== 'studionet' ||
    !feeReceipts.complete
  )
    throw new Error(`Missing current fee identity: ${id}`)
  const receipts = feeReceipts.observations.filter(
    (item) => item.id === id && item.sourceSha256 === entry.sourceHash
  )
  const coverage = feeCoverage.coverage?.[id] ?? []
  if (
    !receipts.length ||
    coverage.length !== receipts.length ||
    coverage.some(
      (item) =>
        !receipts.some(
          (receipt) =>
            receipt.transactionId === item.transactionId && receipt.receipt.status === 'FINALIZED'
        )
    )
  )
    throw new Error(`Incomplete finalized fee provenance: ${id}`)
  const profile = JSON.parse(
    readFileSync(`.qualification/template-fee-profiles/${id}.json`, 'utf8')
  )
  if (
    profile.sourceHash !== identity.sourceKeccak ||
    profile.network !== 'studionet' ||
    profile.version !== 1
  )
    throw new Error(`Stale fee profile: ${id}`)
  entry.feeProfile = 'partial-observed-profile'
  entry.feeEvidence = {
    network: 'studionet',
    checkedAt: feeCoverage.checkedAt,
    sourceSha256: entry.sourceHash,
    sourceKeccak: identity.sourceKeccak,
    finalizedObservations: receipts.length,
    methods: Object.keys(profile.methods).sort(),
    profileUrl: `/examples/fee-profiles/${id}.json`,
    scope:
      'Observed branches with headroom; not minimum budgets, exhaustive coverage, or a security review.'
  }
  mkdirSync('public/examples/fee-profiles', { recursive: true })
  writeFileSync(
    `public/examples/fee-profiles/${id}.json`,
    JSON.stringify({ ...profile, observationScope: entry.feeEvidence.scope }, null, 2) + '\n'
  )
}
writeFileSync(
  'lib/genlayer/template-qualification.json',
  JSON.stringify(
    {
      scope:
        'Exact-source schema, targeted host checks, observed constructors and method scenarios, and partial fee profiles. Untested branches and independent security review are not certified.',
      examples: entries
    },
    null,
    2
  ) + '\n'
)
console.log(JSON.stringify({ recorded: Object.keys(entries).length }))
