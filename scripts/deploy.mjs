import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const environment = process.argv[2]
if (!['production', 'staging'].includes(environment)) throw new Error('Select production or staging explicitly.')
if (environment === 'production' && process.env.npm_lifecycle_event !== 'deploy') {
  execFileSync(process.execPath, ['scripts/predeploy-check.mjs'], { stdio: 'inherit' })
}
const env = { ...process.env, CLOUDFLARE_ENV: environment }
// Resolve installed executables directly to avoid shell interpolation and Windows batch spawning.
execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], { env, stdio: 'inherit' })
const config = JSON.parse(readFileSync('dist/server/wrangler.json', 'utf8'))
if (config.name !== `shipyard-${environment}`) throw new Error('The generated Worker does not match the selected deployment environment.')
execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'deploy', '--config', 'dist/server/wrangler.json'], { env, stdio: 'inherit' })
