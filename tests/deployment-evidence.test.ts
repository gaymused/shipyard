import { describe, expect, it, vi } from 'vitest'
import { TransactionStatus, ExecutionResult, type GenLayerTransaction } from 'genlayer-js/types'
import type { GenLayerClient } from '@/lib/genlayer/client'
import { inspectDeployment, exactSourceHash } from '@/lib/records/evidence'
import { toHex } from 'viem'

const address = `0x${'2'.repeat(40)}` as const
const hash = `0x${'3'.repeat(64)}` as const
const sender = `0x${'1'.repeat(40)}` as const
const receipt: GenLayerTransaction = {
  statusName: TransactionStatus.FINALIZED,
  txExecutionResultName: ExecutionResult.FINISHED_WITH_RETURN,
  sender,
  lifecycle: { state: 'finalized', outcome: 'accepted' },
  txDataDecoded: {
    type: 'deploy',
    contractAddress: address,
    code: toHex('class Example:\n    pass\n')
  }
}
function fixture(tx = receipt) {
  return {
    verify: vi.fn(async () => ({
      networkId: 'studionet' as const,
      chainId: 61999,
      deploymentId: 'test',
      deploymentFingerprint: 'consensus:test',
      checkedAt: Date.now(),
      feesEnabled: true
    })),
    reader: vi.fn(
      async () =>
        ({
          getTransaction: async () => tx,
          getContractSchemaForCode: async () => ({
            ctor: { params: [], kwparams: {} },
            methods: {}
          })
        }) as unknown as GenLayerClient
    ),
    rpc: vi.fn(async () => ({ hash: `0x${'a'.repeat(64)}` }))
  }
}
describe('registry deployment evidence', () => {
  it('rejects finalized but undetermined consensus and waits for missing outcome evidence', async () => {
    expect(
      await inspectDeployment(
        'studionet',
        address,
        hash,
        fixture({ ...receipt, lifecycle: { state: 'finalized', outcome: 'undetermined' } })
      )
    ).toMatchObject({ status: 'rejected' })
    expect(
      await inspectDeployment(
        'studionet',
        address,
        hash,
        fixture({ ...receipt, lifecycle: { state: 'finalized' } })
      )
    ).toMatchObject({ status: 'pending' })
  })
  it('requires a successful finalized deployment and records exact environment identity', async () => {
    const result = await inspectDeployment('studionet', address, hash, fixture())
    expect(result.status).toBe('confirmed')
    if (result.status !== 'confirmed') throw new Error('Missing evidence')
    expect(result.evidence).toMatchObject({ address, tx_id: hash, sender, successful: true })
    expect(result.evidence.source).toBe('class Example:\n    pass\n')
    expect(result.environment.reset_identity).toBeNull()
    expect(result.environment.genesis_hash).toBe(`0x${'a'.repeat(64)}`)
  })
  it('does not turn unknown execution results or unavailable RPC into proof', async () => {
    expect(
      await inspectDeployment(
        'studionet',
        address,
        hash,
        fixture({ ...receipt, txExecutionResultName: undefined })
      )
    ).toMatchObject({ status: 'pending' })
    const unavailable = fixture()
    unavailable.verify.mockRejectedValue(new Error('offline'))
    expect(await inspectDeployment('studionet', address, hash, unavailable)).toMatchObject({
      status: 'pending'
    })
  })
  it('rejects failed execution and a different created address', async () => {
    expect(
      await inspectDeployment(
        'studionet',
        address,
        hash,
        fixture({ ...receipt, txExecutionResultName: ExecutionResult.FINISHED_WITH_ERROR })
      )
    ).toMatchObject({ status: 'rejected' })
    expect(
      await inspectDeployment('studionet', `0x${'4'.repeat(40)}`, hash, fixture())
    ).toMatchObject({ status: 'rejected' })
  })
  it('keeps consensus incarnations with different genesis identities separate', async () => {
    const one = await inspectDeployment('studionet', address, hash, fixture())
    const changed = fixture()
    changed.rpc.mockResolvedValue({ hash: `0x${'b'.repeat(64)}` })
    const two = await inspectDeployment('studionet', address, hash, changed)
    if (one.status !== 'confirmed' || two.status !== 'confirmed')
      throw new Error('Missing evidence')
    expect(one.environment.identity).not.toBe(two.environment.identity)
  })
  it('preserves meaningful Python string whitespace in source identity', async () => {
    expect(await exactSourceHash('text = """hello \nworld"""')).not.toBe(
      await exactSourceHash('text = """hello\nworld"""')
    )
  })
  it('preserves UTF-8 BOM bytes and does not mislabel a binary payload as Python source', async () => {
    const bom = await inspectDeployment(
      'studionet',
      address,
      hash,
      fixture({
        ...receipt,
        txDataDecoded: {
          type: 'deploy',
          contractAddress: address,
          code: toHex('\uFEFFclass Example:\n    pass\n')
        }
      })
    )
    if (bom.status !== 'confirmed') throw new Error('Missing evidence')
    expect(bom.evidence.source?.charCodeAt(0)).toBe(0xfeff)
    const binary = await inspectDeployment(
      'studionet',
      address,
      hash,
      fixture({
        ...receipt,
        txDataDecoded: { type: 'deploy', contractAddress: address, code: '0xff00' }
      })
    )
    if (binary.status !== 'confirmed') throw new Error('Missing evidence')
    expect(binary.evidence.source).toBeUndefined()
    expect(binary.evidence.schema).toBeUndefined()
  })
  it('admits the observed Studio receipt layout only with matching deployment identities', async () => {
    const studio = {
      ...receipt,
      txDataDecoded: undefined,
      hash,
      typeHex: 1,
      recipient: address,
      to_address: address,
      data: { contract_address: address, contract_code: btoa('class Example:\n    pass\n') }
    } as unknown as GenLayerTransaction
    const result = await inspectDeployment('studionet', address, hash, fixture(studio))
    expect(result.status).toBe('confirmed')
    if (result.status === 'confirmed')
      expect(result.evidence.source).toBe('class Example:\n    pass\n')
    expect(
      await inspectDeployment(
        'studionet',
        address,
        hash,
        fixture({ ...studio, recipient: `0x${'9'.repeat(40)}` })
      )
    ).toMatchObject({ status: 'rejected' })
    expect(
      await inspectDeployment('studionet', address, `0x${'9'.repeat(64)}`, fixture(studio))
    ).toMatchObject({ status: 'pending' })
    expect(
      await inspectDeployment('testnet-bradbury', address, hash, fixture(studio))
    ).toMatchObject({ status: 'pending' })
  })
})
