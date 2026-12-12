/** Compare the installed AppKit validator with the patched Zod candidate.
 * No dependency files, wallet state, network sessions, or user data are changed.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'

const packageEntry = import.meta.resolve('@reown/appkit-wallet')
const directory = resolve(dirname(fileURLToPath(packageEntry)), '../src')
const modulePath = resolve(directory, 'W3mFrameSchema.js')
const original = await import(pathToFileURL(modulePath).href)
const require = createRequire(import.meta.url)
const baselineRequire = createRequire(modulePath)
if (baselineRequire('zod/package.json').version === '4.6.7') {
  const fixtures = JSON.parse(
    readFileSync('.qualification/wallet-schema-baseline-fixtures.json', 'utf8')
  )
  for (const fixture of fixtures) {
    const schema = original[fixture.schema] ?? original.W3mFrameSchema[fixture.schema]
    const result = schema.safeParse(fixture.input)
    assert.equal(
      result.success,
      fixture.success,
      `Installed acceptance changed for ${fixture.schema}`
    )
    if (result.success)
      assert.deepEqual(JSON.parse(JSON.stringify(result.data) ?? 'null'), fixture.data ?? null)
    else assert.equal(typeof result.error.message, 'string')
  }
  const report = {
    checkedAt: new Date().toISOString(),
    installedVersion: '4.6.7',
    fixtures: fixtures.length,
    result: 'passed',
    scope: 'Actual installed consumer against the retained pre-update baseline.'
  }
  writeFileSync(
    '.qualification/wallet-schema-installed-compatibility.json',
    JSON.stringify(report, null, 2)
  )
  console.log(JSON.stringify(report))
  process.exit(0)
}
const candidateZod = pathToFileURL(require.resolve('zod')).href
const source = readFileSync(modulePath, 'utf8')
  .replace("from 'zod'", `from '${candidateZod}'`)
  .replace(
    "from './W3mFrameConstants.js'",
    `from '${pathToFileURL(resolve(directory, 'W3mFrameConstants.js')).href}'`
  )
const candidate = await import(
  'data:text/javascript;base64,' + Buffer.from(source).toString('base64')
)

function sample(schema) {
  const def = schema._def
  switch (def.typeName) {
    case 'ZodObject':
      return Object.fromEntries(
        Object.entries(def.shape()).map(([key, value]) => [key, sample(value)])
      )
    case 'ZodString':
      return def.checks.some((check) => check.kind === 'email')
        ? 'wallet@example.com'
        : def.checks.some((check) => check.kind === 'startsWith')
          ? def.checks.find((check) => check.kind === 'startsWith').value + '1234'
          : 'sample'
    case 'ZodNumber':
      return 1
    case 'ZodBoolean':
      return true
    case 'ZodLiteral':
      return def.value
    case 'ZodEnum':
      return def.values[0]
    case 'ZodArray':
      return [sample(def.type)]
    case 'ZodRecord':
      return { sample: sample(def.valueType) }
    case 'ZodOptional':
    case 'ZodNullable':
      return sample(def.innerType)
    case 'ZodUnion':
      return sample(def.options[0])
    case 'ZodIntersection':
      return { ...sample(def.left), ...sample(def.right) }
    case 'ZodAny':
    case 'ZodUnknown':
      return 'sample'
    default:
      throw new Error('An unreviewed schema type requires a qualification update: ' + def.typeName)
  }
}
function branches(schema) {
  return schema._def.typeName === 'ZodUnion' ? schema._def.options.flatMap(branches) : [schema]
}
const checked = []
const fixtures = []
function compare(name, baseline, patched, inputs) {
  let accepted = 0
  for (const input of inputs) {
    const a = baseline.safeParse(input),
      b = patched.safeParse(input)
    assert.equal(b.success, a.success, `Acceptance changed for ${name}`)
    if (a.success) {
      accepted++
      assert.deepEqual(b.data, a.data, `Parsed values changed for ${name}`)
    } else assert.equal(typeof b.error.message, 'string')
    fixtures.push({
      schema: name.startsWith('appEvent:')
        ? 'appEvent'
        : name.startsWith('frameEvent:')
          ? 'frameEvent'
          : name,
      input,
      success: a.success,
      ...(a.success ? { data: a.data } : {})
    })
  }
  assert(accepted > 0, `No positive fixture for ${name}`)
  checked.push({ name, fixtures: inputs.length, accepted })
}
for (const [name, schema] of Object.entries(original)) {
  if (typeof schema?.safeParse !== 'function') continue
  const valid = sample(schema)
  compare(name, schema, candidate[name], [
    valid,
    undefined,
    null,
    [],
    {},
    false,
    42,
    typeof valid === 'object' ? { ...valid, unexpected: 'stripped' } : valid
  ])
}
for (const kind of ['appEvent', 'frameEvent']) {
  for (const branch of branches(original.W3mFrameSchema[kind])) {
    const valid = sample(branch)
    compare(
      `${kind}:${valid.type}`,
      original.W3mFrameSchema[kind],
      candidate.W3mFrameSchema[kind],
      [
        valid,
        { ...valid, payload: null },
        { ...valid, payload: 12 },
        { ...valid, id: 1 },
        { ...valid, unexpected: 'stripped' }
      ]
    )
  }
}
mkdirSync('.qualification', { recursive: true })
const report = {
  checkedAt: new Date().toISOString(),
  consumer: '@reown/appkit-wallet',
  consumerVersion: JSON.parse(readFileSync(resolve(directory, '../../../package.json'), 'utf8'))
    .version,
  baselineVersion: baselineRequire('zod/package.json').version,
  candidateVersion: require('zod/package.json').version,
  checked,
  scope:
    'Exact installed schema module, positive/negative exported schemas and every top-level app/frame event branch; not a vendor wallet or relay certification.'
}
writeFileSync('.qualification/wallet-schema-compatibility.json', JSON.stringify(report, null, 2))
writeFileSync('.qualification/wallet-schema-baseline-fixtures.json', JSON.stringify(fixtures))
console.log(
  JSON.stringify({
    schemas: checked.length,
    fixtures: checked.reduce((sum, x) => sum + x.fixtures, 0),
    baselineVersion: report.baselineVersion,
    candidateVersion: report.candidateVersion
  })
)
