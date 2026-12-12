import { describe, expect, it } from 'vitest'
import { verifyNetwork } from '@/lib/genlayer/capabilities'
import { createReadClient } from '@/lib/genlayer/client'
import { RUNNER_MANIFESTS } from '@/lib/genlayer/runners'
import { feeEstimateOptions } from '@/lib/genlayer/fees'
import { record } from '@/lib/genlayer/rpc'

// Explicitly opt in. These tests only read capabilities, compile schemas, and
// quote fees. They do not sign, deploy, fund, or change remote state.
describe.runIf(process.env.SHIPYARD_LIVE_RPC_TESTS === '1')('hosted compatibility', () => {
  for (const network of ['studionet', 'studio-dev'] as const) {
    it(`${network} verifies identity and quotes current fees`, async () => {
      const capabilities = await verifyNetwork(network)
      const client = await createReadClient(network)
      const quote = await client.estimateTransactionFees(
        feeEstimateOptions(
          undefined,
          'low',
          record(capabilities.feeConfig?.defaultFees).distribution
        )
      )
      expect(typeof capabilities.feesEnabled).toBe('boolean')
      expect(quote.policy.enabled).toBe(capabilities.feesEnabled)
      expect(quote.feeValue).toBeGreaterThanOrEqual(0n)
    }, 45_000)
    for (const [name, manifest] of Object.entries(RUNNER_MANIFESTS)) {
      it(`${network} compiles the ${name} compatibility probe`, async () => {
        const source = `# { "Depends": "py-genlayer:${manifest.single}" }\n${manifest.importStyle}\nclass CompatibilityProbe(${manifest.baseClass}):\n    greeting: str\n    def __init__(self, greeting: str):\n        self.greeting = greeting\n    @gl.public.view\n    def get_greeting(self) -> str:\n        return self.greeting\n`
        const schema = await (await createReadClient(network)).getContractSchemaForCode(source)
        expect(schema.ctor.params).toEqual([['greeting', 'string']])
        expect(schema.methods.get_greeting.readonly).toBe(true)
      }, 25_000)
    }
  }
})
