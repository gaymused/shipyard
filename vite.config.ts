import { defineConfig } from 'vite'
import vinext from 'vinext'
import { cloudflare } from '@cloudflare/vite-plugin'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

export default defineConfig({
  plugins: [
    {
      name: 'shipyard-lit-server-entries',
      enforce: 'pre',
      resolveId(source) {
        // Workers resolve browser exports by default. AppKit's Lit dependency
        // needs its published server entry during React server rendering.
        // Keep browser resolution and other packages' Worker exports unchanged.
        if (
          ['rsc', 'ssr'].includes(this.environment.name) &&
          /^(?:lit|lit-html|lit-element|@lit\/reactive-element)(?:\/|$)/.test(source)
        ) {
          return require.resolve(source).replaceAll('\\', '/')
        }
      }
    },
    vinext(),
    cloudflare({
      viteEnvironment: {
        name: 'rsc',
        childEnvironments: ['ssr']
      }
    })
  ]
})
