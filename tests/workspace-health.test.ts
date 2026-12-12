import { describe, expect, it, vi } from 'vitest'
import { sha256, toBytes } from 'viem'
import type { GenLayerClient } from '@/lib/genlayer/client'
import { inspectDeploymentHealth } from '@/lib/workspaces/deployment-health'

const source = toBytes('exact source\n'),
  schema = {
    ctor: { params: [], kwparams: {} },
    methods: { get_value: { params: [], kwparams: {}, readonly: true, ret: 'int' } }
  }
const target = {
  network: 'studionet' as const,
  environmentId: 'studionet:original',
  address: '0x2da9469b932a1317386638b941fb30b5b825a32e',
  sourceHash: sha256(source),
  schema
}
const fixture = () => {
  const code = vi.fn(async () => source),
    readSchema = vi.fn(async () => schema)
  return {
    code,
    readSchema,
    identity: vi.fn(async () => target.environmentId),
    reader: vi.fn(
      async () =>
        ({ getContractCodeBytes: code, getContractSchema: readSchema }) as unknown as GenLayerClient
    )
  }
}
describe('manual deployment availability and drift evidence', () => {
  it('checks exact bytes and normalized schema with checksummed target and before/after identity guards', async () => {
    const f = fixture(),
      result = await inspectDeploymentHealth(target, f)
    expect(result).toMatchObject({
      status: 'matched',
      environment: 'matched',
      source: 'matched',
      schema: 'matched'
    })
    expect(f.code).toHaveBeenCalledWith('0x2DA9469b932a1317386638B941fb30B5b825a32e')
    expect(f.identity).toHaveBeenCalledTimes(2)
  })
  it('does not inspect a contract from a different current environment', async () => {
    const f = fixture()
    f.identity.mockResolvedValue('studionet:reset')
    expect(await inspectDeploymentHealth(target, f)).toMatchObject({
      status: 'environment-drift',
      source: 'unavailable',
      schema: 'unavailable'
    })
    expect(f.reader).not.toHaveBeenCalled()
  })
  it('rejects observations spanning an environment change and does not certify malformed evidence', async () => {
    const f = fixture()
    f.identity.mockResolvedValueOnce(target.environmentId).mockResolvedValueOnce('studionet:reset')
    expect((await inspectDeploymentHealth(target, f)).status).toBe('environment-drift')
    const changed = fixture()
    changed.code.mockResolvedValue(toBytes('modified source'))
    expect((await inspectDeploymentHealth(target, changed)).source).toBe('changed')
    const missing = fixture()
    missing.code.mockRejectedValue(new Error('private provider diagnostic'))
    const result = await inspectDeploymentHealth({ ...target, schema: {} }, missing)
    expect(result).toMatchObject({
      status: 'partial',
      source: 'unavailable',
      schema: 'unavailable'
    })
    expect(JSON.stringify(result)).not.toContain('private provider')
  })
})
