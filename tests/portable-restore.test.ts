import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { preparePortableRestore } from '../scripts/prepare-portable-restore.mjs'

const digest = (text: string | Uint8Array) => createHash('sha256').update(text).digest('hex')
const statement = 'ALTER TABLE ONLY public.example ALTER COLUMN id SET (pg_attver=101135488);'
function fixture(newline = '\n') {
  const source = Buffer.from(['CREATE TABLE public.example (id bigint NOT NULL);', statement, 'INSERT INTO public.example VALUES (1);', ''].join(newline))
  const output = Buffer.from(['CREATE TABLE public.example (id bigint NOT NULL);', 'INSERT INTO public.example VALUES (1);', ''].join(newline))
  return { source, output, plan: { version: 1, sourceSha256: digest(source), outputSha256: digest(output), exclusions: [{ line: 2, statement }] } }
}
it.each(['\n', '\r\n'])('preserves every nonexcluded byte, data and line ending for a reviewed export %j', newline => {
  const f = fixture(newline), result = preparePortableRestore(f.source, f.plan)
  expect(result.output).toEqual(f.output)
  expect(result.manifest).toMatchObject({ omittedStatements: 1, sourceSha256: digest(f.source), outputSha256: digest(f.output) })
  expect(f.source.toString()).toContain(statement)
})
it.each(['source', 'output', 'line', 'statement', 'duplicate', 'empty', 'unlisted'])('rejects a mismatched or incomplete review boundary: %s', failure => {
  const f = fixture()
  if (failure === 'source') f.source[0] = 0x41
  if (failure === 'output') f.plan.outputSha256 = '0'.repeat(64)
  if (failure === 'line') f.plan.exclusions[0].line = 1
  if (failure === 'statement') f.plan.exclusions[0].statement = 'DROP TABLE public.example;'
  if (failure === 'duplicate') f.plan.exclusions.push({ ...f.plan.exclusions[0] })
  if (failure === 'empty') f.plan.exclusions = []
  if (failure === 'unlisted') { f.source = Buffer.concat([f.source, Buffer.from(statement)]); f.plan.sourceSha256 = digest(f.source) }
  expect(() => preparePortableRestore(f.source, f.plan)).toThrow()
})
it('refuses malformed encoding rather than replacing original SQL bytes', () => {
  const f = fixture(), source = Buffer.concat([f.source, Buffer.from([0xff])])
  expect(() => preparePortableRestore(source, { ...f.plan, sourceSha256: digest(source) })).toThrow()
})
