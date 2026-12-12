/** Derive current-source method coverage without making network requests. */
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { keccak256, toHex } from 'viem'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const network = process.env.SHIPYARD_TEMPLATE_NETWORK ?? 'studionet'
if (!['studionet', 'studio-dev'].includes(network))
  throw new Error('Unsupported qualification network.')
const suffix = network === 'studionet' ? '' : '-studio-dev'
const runtime = read('.qualification/template-runtime.json')
const views = read(`.qualification/template-views${suffix}.json`).observations
const ledger = read(`.qualification/template-methods${suffix}.json`)
const fees = read('.qualification/template-fee-observations.json')
const templates = []
for (const schema of runtime.filter((entry) => entry.network === network)) {
  const source = readFileSync(`contracts/examples/${schema.template}.py`, 'utf8')
  const sha = '0x' + createHash('sha256').update(source).digest('hex')
  if (schema.status !== 'schema-checked' || schema.sourceHash !== keccak256(toHex(source)))
    throw new Error(`Missing current runtime schema: ${schema.template}`)
  const currentViews = views.filter(
    (entry) => entry.id === schema.template && entry.sourceHash === sha && entry.status === 'passed'
  )
  const currentCases = Object.entries(ledger.cases).filter(
    ([key, entry]) =>
      key.split(':')[0] === schema.template && entry.sourceHash === sha && entry.checked
  )
  templates.push({
    id: schema.template,
    sourceSha256: sha,
    methods: Object.entries(schema.schema.methods).map(([name, method]) => {
      const successfulCases = currentCases.filter(
        ([, entry]) =>
          entry.transaction?.method === name &&
          entry.transaction.successful &&
          entry.transaction.consensusOutcome === 'accepted'
      )
      const rejectionCases = currentCases.filter(
        ([, entry]) =>
          entry.transaction?.method === name &&
          entry.transaction?.phase === 'failed' &&
          entry.transaction?.executionResultName === 'FINISHED_WITH_ERROR'
      )
      const reads = [
        ...currentViews.flatMap((entry) =>
          entry.checks.filter((check) => check.method === name && Object.hasOwn(check, 'actual'))
        ),
        ...currentCases.flatMap(([, entry]) =>
          (entry.reads ?? []).filter(
            (check) => check.method === name && Object.hasOwn(check, 'actual')
          )
        )
      ]
      const observedFees = fees.observations.filter(
        (entry) =>
          fees.network === network &&
          entry.id === schema.template &&
          entry.sourceSha256 === sha &&
          entry.method === name
      )
      return {
        method: name,
        readonly: method.readonly,
        successfulLiveWrites: successfulCases.length,
        rejectedLiveWrites: rejectionCases.length,
        checkedLiveReads: reads.length,
        finalizedFeeObservations: observedFees.length,
        status: method.readonly
          ? reads.length
            ? 'selected-reads-passed'
            : 'missing-live-read'
          : successfulCases.length
            ? 'selected-write-passed'
            : rejectionCases.length
              ? 'rejection-only'
              : 'missing-live-write'
      }
    })
  })
}
if (templates.length !== 20) throw new Error('Expected all twenty current templates.')
const methods = templates.flatMap((entry) => entry.methods)
const report = {
  network,
  checkedAt: new Date().toISOString(),
  scope:
    'Method-level observations only; neither all branches nor adversarial inputs are certified.',
  summary: {
    templates: templates.length,
    publicMethods: methods.length,
    missingReads: methods.filter((method) => method.status === 'missing-live-read').length,
    missingWrites: methods.filter((method) => method.status === 'missing-live-write').length,
    rejectionOnly: methods.filter((method) => method.status === 'rejection-only').length
  },
  templates
}
writeFileSync(
  `.qualification/template-method-coverage${suffix}.json`,
  JSON.stringify(report, null, 2)
)
console.log(JSON.stringify(report.summary))
