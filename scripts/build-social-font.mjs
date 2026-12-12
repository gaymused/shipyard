import { readFileSync, writeFileSync } from 'node:fs'

const input = 'public/fonts/space-grotesk-latin-400-normal.woff'
const output = 'lib/metadata/social-font.generated.ts'
const data = readFileSync(input)
if (data.subarray(0, 4).toString() !== 'wOFF') throw new Error('Expected the licensed WOFF1 social font.')
const text = `// Generated from ${input}. Run node scripts/build-social-font.mjs.\nexport const socialFontBase64 = '${data.toString('base64')}'\n`
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== text) throw new Error('The social font bundle is stale.')
  console.log('Social font bundle is current.')
} else writeFileSync(output, text)
