import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
const patterns = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /sk-or-v1-[0-9a-f]{64}\b/i,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/,
  /\bsb_secret_[A-Za-z0-9_-]{20,}\b/,
]
const failures = []
for (const path of files) {
  if (!existsSync(path) || path === 'scripts/check-secrets.mjs' || !/\.(?:[cm]?jsx?|tsx?|jsonc?|md|txt|ya?ml|css|sql|ps1|example)$/i.test(path)) continue
  const text = readFileSync(path, 'utf8')
  if (patterns.some(pattern => pattern.test(text))) failures.push(path)
  for (const candidate of text.match(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g) ?? []) {
    try { if (JSON.parse(Buffer.from(candidate.split('.')[1], 'base64url').toString('utf8')).role === 'service_role') failures.push(path) } catch { /* Ignore strings that are not JWTs. */ }
  }
}
if (failures.length) {
  console.error(`Potential credentials found in owned source. Values are not printed.\n${[...new Set(failures)].join('\n')}`)
  process.exitCode = 1
} else console.log('Credential source check passed.')
