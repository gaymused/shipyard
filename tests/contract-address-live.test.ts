import { readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createReadClient, readContractMethod } from '@/lib/genlayer/client'

describe.runIf(process.env.SHIPYARD_ADDRESS_CASING === '1')(
  'actual lowercase catalog contract reference',
  () => {
    it('loads the package schema, code bytes, and current value from its lowercase stored address', async () => {
      const fixture = JSON.parse(readFileSync('.qualification/package-execution.json', 'utf8'))
      const checksum = fixture.deployment.transaction.contractAddress as `0x${string}`
      const address = checksum.toLowerCase() as `0x${string}`
      expect(address).not.toBe(checksum)
      const reader = await createReadClient('studionet')
      const schema = await reader.getContractSchema(address)
      expect(schema.methods.get_value.readonly).toBe(true)
      expect(schema.methods.set_prefix.readonly).toBe(false)
      const bytes = await reader.getContractCodeBytes(address)
      expect(bytes).toEqual(new Uint8Array(readFileSync('tests/fixtures/package-probe.zip')))
      const value = await readContractMethod('studionet', address, 'get_value')
      expect(value).toBe('Updated from a multi-file package')
      writeFileSync(
        '.qualification/contract-address-live.json',
        JSON.stringify(
          {
            checkedAt: new Date().toISOString(),
            network: 'studionet',
            storedAddress: address,
            rpcAddress: checksum,
            schemaMethods: Object.keys(schema.methods),
            exactCodeBytes: true,
            value,
            scope: 'Actual public RPC reads; no wallet, signature, or chain submission'
          },
          null,
          2
        )
      )
    }, 120000)
  }
)
