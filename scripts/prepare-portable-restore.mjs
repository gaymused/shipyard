import { createHash } from 'node:crypto'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const hash = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)

/** Offline preparation for a manually reviewed, exact SQL export. This is not
 * a SQL parser, database restore or provider backup verifier. A reviewer must
 * establish that each listed statement is top-level metadata in this export.
 * Both original and expected output digests are mandatory review boundaries. */
export function preparePortableRestore(source, plan) {
  if (!(source instanceof Uint8Array) || source.byteLength === 0 || source.byteLength > 64 * 1024 * 1024 ||
      !plan || plan.version !== 1 || !hash(plan.sourceSha256) || !hash(plan.outputSha256) ||
      digest(source) !== plan.sourceSha256 || !Array.isArray(plan.exclusions) ||
      plan.exclusions.length === 0 || plan.exclusions.length > 4096) throw Error('Exact reviewed restore plan required.')
  // Avoid silently changing a byte-order mark or replacing malformed UTF-8.
  if (source[0] === 0xef && source[1] === 0xbb && source[2] === 0xbf) throw Error('Unsupported export encoding.')
  const text = new TextDecoder('utf-8', { fatal: true }).decode(source)
  if (text.includes('\0')) throw Error('Unsupported export encoding.')
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? []
  const omitted = new Set()
  let previous = 0
  for (const entry of plan.exclusions) {
    if (!entry || !Number.isSafeInteger(entry.line) || entry.line <= previous || entry.line > lines.length ||
        typeof entry.statement !== 'string' ||
        !/^ALTER TABLE ONLY public\.[a-z_]+ ALTER COLUMN [a-z_]+ SET \(pg_attver=[0-9]+\);$/.test(entry.statement) ||
        lines[entry.line - 1].replace(/\r?\n$/, '') !== entry.statement) throw Error('Restore exclusion does not match reviewed metadata.')
    previous = entry.line
    omitted.add(entry.line - 1)
  }
  const output = Buffer.from(lines.filter((_, index) => !omitted.has(index)).join(''), 'utf8')
  if (output.includes(Buffer.from('pg_attver')) || digest(output) !== plan.outputSha256)
    throw Error('Portable output does not match the reviewed export.')
  return { output, manifest: { version: 1, sourceSha256: plan.sourceSha256,
    outputSha256: plan.outputSha256, planSha256: digest(Buffer.from(JSON.stringify(plan))),
    omittedStatements: omitted.size, sourceBytes: source.byteLength, outputBytes: output.byteLength,
    scope: 'Offline reviewed application SQL preparation only; not database execution, hosted recovery or Auth/Storage restoration.' } }
}

async function main(args) {
  if (args.length !== 3) throw Error('Usage: node scripts/prepare-portable-restore.mjs INPUT_SQL REVIEWED_PLAN_JSON NEW_OUTPUT_DIRECTORY')
  const planBytes = await readFile(args[1])
  if (planBytes.length > 1024 * 1024) throw Error('Review plan too large.')
  const result = preparePortableRestore(await readFile(args[0]), JSON.parse(planBytes.toString('utf8')))
  const target = resolve(args[2])
  // Never overwrite an export, evidence directory or partially prepared result.
  // On Windows use a parent directory with a verified private NTFS ACL; mode
  // alone does not establish that ACL. Do not use either file until both exist.
  await mkdir(target, { mode: 0o700 })
  await writeFile(resolve(target, 'application.sql'), result.output, { flag: 'wx', mode: 0o600 })
  await writeFile(resolve(target, 'manifest.json'), JSON.stringify(result.manifest, null, 2), { flag: 'wx', mode: 0o600 })
  console.log('Reviewed offline export prepared. No database connection or restore was performed.')
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  main(process.argv.slice(2)).catch(() => { console.error('Restore preparation failed; retain original evidence and inspect partial output privately.'); process.exitCode = 1 })
