import { readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { keccak256, toHex } from 'viem'
import { inspectContractPackage } from '@/lib/genlayer/contract-package'
import { createReadClient } from '@/lib/genlayer/client'
import { checkedRuntimeSchema } from '@/lib/genlayer/validation'
import type { NetworkId } from '@/types'

describe.runIf(process.env.SHIPYARD_PACKAGE_SCHEMA === '1')(
  'actual multi-file runtime schemas',
  () => {
    it('checks unchanged ZIP bytes on both hosted runtimes', async () => {
      const pkg = inspectContractPackage(readFileSync('tests/fixtures/package-probe.zip'))
      const observations = []
      for (const network of ['studionet', 'studio-dev'] as NetworkId[]) {
        const schema = checkedRuntimeSchema(
          await (await createReadClient(network)).getContractSchemaForCode(pkg.bytes)
        )
        expect(schema.ctor.params[0][0]).toBe('prefix')
        expect(schema.methods.get_value.readonly).toBe(true)
        expect(schema.methods.set_prefix.readonly).toBe(false)
        observations.push({
          network,
          sourceHash: keccak256(toHex(pkg.bytes)),
          bytes: pkg.bytes.length,
          status: 'schema-checked',
          checkedAt: new Date().toISOString()
        })
        writeFileSync('.qualification/package-runtime.json', JSON.stringify(observations, null, 2))
      }
      expect(observations).toHaveLength(2)
    }, 120000)
  }
)
