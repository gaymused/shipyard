import { execFileSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'

// Inspect owned source, including maintained planning documents ignored by Git.
const paths = new Set(execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean))
for (const path of ['ROADMAP.md', 'CLARKE-QUEST-PRD.md', 'skills/PLAN.md']) {
  if (existsSync(path)) paths.add(path)
}
const forbidden = /[\u2014\u2e3a\u2e3b]|\\u(?:2014|\{0*2014\})|&mdash;?|&#0*8212;?|&#x0*2014;?|\\0{0,2}2014(?:\s|$|["';}])/i
const extensions = /\.(?:[cm]?jsx?|tsx?|jsonc?|md|txt|ya?ml|css|svg|sql|ps1|html|xml|py|sh|toml|ini|example)$/i
const failures = []
const retiredFont = /(?:font-family\s*:|fontFamily\s*:)[^\n]*(?:Space[ -]Grotesk|Instrument[ -]Serif|IBM[ -]Plex[ -]Mono|Fira[ -]Code|JetBrains[ -]Mono)/i
for (const path of [...paths].sort()) {
  if ((!extensions.test(path) && !/(?:^|\/)(?:LICENSE|\.gitignore|\.nvmrc|\.editorconfig)$/.test(path)) || !existsSync(path)) continue
  const lines = readFileSync(path, 'utf8').split(/\r?\n/)
  lines.forEach((line, index) => {
    // Detection expressions use escapes and are not rendered product copy.
    if (path === 'scripts/check-copy.mjs' && line.includes('const forbidden =')) return
    if (forbidden.test(line)) failures.push(`${path}:${index + 1}`)
    // The owner explicitly retained the original hero typefaces.
    const approvedHeroFont = path === 'components/landing/reference/reference.css' && /^(?:@font-face \{ font-family: '(?:Space Grotesk|Instrument Serif)'|\.landing-reference \.hero-title(?: \.line-b)? \{)/.test(line)
    // Optional user-selected typography does not replace the Inter default.
    const approvedOptionalFont = path === 'app/typography.css' && /^@font-face \{ font-family:'Space Grotesk';/.test(line)
    if (/^(app|components|lib)\//.test(path) && retiredFont.test(line) && !approvedHeroFont && !approvedOptionalFont)
      failures.push(`${path}:${index + 1} (retired font declaration)`)
  })
}
if (failures.length) {
  console.error(`Unsupported dash punctuation in owned source:\n${failures.join('\n')}`)
  process.exitCode = 1
} else {
  console.log('Copy check passed.')
}
