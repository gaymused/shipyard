import { afterAll, describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { keccak256, toHex } from 'viem'
import { TEMPLATES } from '@/lib/genlayer/templates'
import { createReadClient } from '@/lib/genlayer/client'

const observations: unknown[] = []
describe.runIf(process.env.SHIPYARD_TEMPLATE_TESTS === '1')(
  'template runtime schema matrix',
  () => {
    afterAll(() => {
      const path = '.qualification/template-runtime.json'
      const previous = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : []
      const byIdentity = new Map<string, unknown>()
      for (const entry of [...previous, ...observations] as Array<{
        network: string
        template: string
      }>)
        byIdentity.set(`${entry.network}:${entry.template}`, entry)
      writeFileSync(path, JSON.stringify([...byIdentity.values()], null, 2))
    })
    for (const network of ['studionet', 'studio-dev'] as const)
      for (const template of TEMPLATES) {
        it(`${network}: ${template.id}`, async () => {
          const entry = {
            network,
            template: template.id,
            sourceHash: keccak256(toHex(template.source)),
            checkedAt: new Date().toISOString()
          }
          try {
            const schema = await (
              await createReadClient(network)
            ).getContractSchemaForCode(template.source)
            observations.push({ ...entry, status: 'schema-checked', schema })
            expect(schema).toHaveProperty('ctor.params')
            expect(Object.keys(schema.methods).length).toBeGreaterThan(0)
          } catch (cause) {
            observations.push({
              ...entry,
              status: 'rejected',
              error:
                cause instanceof Error
                  ? cause.message.slice(0, 3000)
                  : 'Runtime rejected the schema'
            })
            throw cause
          }
        }, 60_000)
      }
  }
)
