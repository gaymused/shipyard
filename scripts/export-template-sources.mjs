import ts from 'typescript'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

// Compile only repository-owned constant modules. Generated AI artifacts are
// never imported or executed by this exporter.
function evaluate(path, modules = {}) {
  const source = readFileSync(path,'utf8')
  const compiled = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  const exports = {}
  const require = name => { if (!Object.hasOwn(modules,name)) throw new Error(`Unexpected template dependency: ${name}`); return modules[name] }
  new Function('exports','require',compiled)(exports,require)
  return exports
}
const runners = evaluate('lib/genlayer/runners.ts')
const { TEMPLATES } = evaluate('lib/genlayer/templates.ts',{'./runners':runners})
mkdirSync('.qualification/template-sources',{recursive:true})
const records = TEMPLATES.map(template => {
  if (!/^[a-z0-9-]+$/.test(template.id)) throw new Error('Unsupported template ID.')
  writeFileSync(`.qualification/template-sources/${template.id}.py`,template.source)
  return {id:template.id,sourceHash:`0x${createHash('sha256').update(template.source,'utf8').digest('hex')}`,runner:template.source.match(/py-genlayer:([^"\s}]+)/)?.[1],source:template.source}
})
writeFileSync('.qualification/template-sources/index.json',JSON.stringify(records,null,2))
console.log(JSON.stringify({exported:records.length}))
