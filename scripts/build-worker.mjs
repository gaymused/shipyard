import { execFileSync } from 'node:child_process'

const environment = process.argv[2]
if (!['production', 'staging'].includes(environment)) throw new Error('Select production or staging explicitly.')
execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], {
  env: { ...process.env, CLOUDFLARE_ENV: environment }, stdio: 'inherit',
})
