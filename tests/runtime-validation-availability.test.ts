import { afterEach, expect, it, vi } from 'vitest'
import { validateRuntimeSource } from '@/lib/genlayer/validation'

const { createReadClient } = vi.hoisted(() => ({ createReadClient: vi.fn() }))
vi.mock('@/lib/genlayer/client', () => ({ createReadClient }))
afterEach(() => vi.resetAllMocks())

const source = `import genlayer as gl

class Probe(gl.contract.Contract):
    def __init__(self):
        pass

    @gl.public.view
    def read(self) -> int:
        return 1
`

it('reports missing and mismatched runtimes separately from contract rejection', async () => {
  for (const [deployment, reason] of [
    ['testnet-clarke', 'No deployment-specific Intelligent Contract node is configured for this environment.'],
    ['testnet-bradbury', 'The SDK and RPC point to a different consensus deployment.'],
  ] as const) {
    createReadClient.mockRejectedValueOnce(new Error(reason))
    expect(await validateRuntimeSource(source, deployment)).toMatchObject({ status: 'unavailable', network: deployment, errors: [reason] })
  }
  createReadClient.mockResolvedValueOnce({ getContractSchemaForCode: async () => { throw new Error('Compiler rejected the contract') } })
  expect(await validateRuntimeSource(source, 'studionet')).toMatchObject({ status: 'rejected', errors: ['Compiler rejected the contract'] })
})
