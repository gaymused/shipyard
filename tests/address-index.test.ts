import { beforeEach, describe, expect, it, vi } from 'vitest'
const state = vi.hoisted(() => ({
  rpc: vi.fn(),
  request: vi.fn(),
  identity: vi.fn(),
  write: vi.fn(),
  deployment: vi.fn(),
  store: vi.fn()
}))
vi.mock('@/lib/supabase/server', () => ({ getSupabaseAdmin: () => ({ rpc: state.rpc }) }))
vi.mock('@/lib/genlayer/environment', () => ({
  readEnvironmentIdentity: (...args: unknown[]) => state.identity(...args)
}))
vi.mock('@/lib/genlayer/rpc', () => ({
  rpcRequest: (...args: unknown[]) => state.request(...args),
  record: (value: unknown) => (value && typeof value === 'object' ? value : {})
}))
vi.mock('@/lib/records/write-evidence', () => ({
  inspectWrite: (...args: unknown[]) => state.write(...args)
}))
vi.mock('@/lib/records/evidence', () => ({
  inspectDeployment: (...args: unknown[]) => state.deployment(...args)
}))
vi.mock('@/lib/records/store', () => ({
  storeConfirmedDeployment: (...args: unknown[]) => state.store(...args)
}))
import { addressHistoryHashes, runAddressIndexBatch } from '@/lib/records/address-index'
const address = '0x' + 'a'.repeat(40),
  hash = '0x' + '1'.repeat(64),
  second = '0x' + '2'.repeat(64)
const job = () => ({
  environment_id: 'studionet:original',
  network: 'studionet',
  address,
  cursor: 0,
  hashes: null,
  lease_token: 'lease'
})
describe('bounded durable address inspection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.rpc.mockImplementation(async (name) => ({
      data: name === 'claim_address_index_job' ? job() : true,
      error: null
    }))
    state.identity.mockResolvedValue('studionet:original')
    state.request.mockResolvedValue([
      { hash, from_address: '0x' + 'b'.repeat(40), to_address: address },
      { hash: second, to_address: address }
    ])
    state.write.mockResolvedValue({
      status: 'observed',
      environment: { identity: 'studionet:original' },
      evidence: { environment_id: 'studionet:original', tx_id: hash, address },
      receipt: {}
    })
    state.deployment.mockResolvedValue({ status: 'rejected' })
  })
  it('deduplicates and orders only valid exact-address history and refuses oversized or unsupported data', () => {
    expect(
      addressHistoryHashes(
        [
          { hash, to_address: address },
          { hash, from_address: address }
        ],
        address
      )
    ).toEqual([hash])
    expect(() => addressHistoryHashes([{ hash, to_address: 'unrelated' }], address)).toThrow(
      'unsupported-history'
    )
    expect(() =>
      addressHistoryHashes(Array(2001).fill({ hash, to_address: address }), address)
    ).toThrow('response-limit')
  })
  it('persists snapshot then independently admits at most two observations before completing', async () => {
    const result = await runAddressIndexBatch()
    expect(result).toMatchObject({ claimed: true, processed: 2, remaining: 0 })
    expect(
      state.rpc.mock.calls
        .filter((call) => call[0] === 'checkpoint_address_index_job')
        .map((call) => call[1].p_outcome)
    ).toEqual(['snapshot', 'observed', 'observed', 'complete'])
    expect(state.request.mock.calls[0][2]).toEqual([expect.stringMatching(/^0x/)])
    expect(state.write).toHaveBeenCalledTimes(2)
  })
  it('resumes a captured cursor without fetching another unpaginated upstream list', async () => {
    state.rpc.mockImplementation(async (name) => ({
      data:
        name === 'claim_address_index_job'
          ? {
              ...job(),
              hashes: [hash, second, '0x' + '3'.repeat(64), '0x' + '4'.repeat(64)],
              cursor: 1
            }
          : true,
      error: null
    }))
    expect(await runAddressIndexBatch()).toMatchObject({ processed: 2, remaining: 1 })
    expect(state.request).not.toHaveBeenCalled()
    expect(state.write.mock.calls.map((call) => call[1])).toEqual([second, '0x' + '3'.repeat(64)])
    expect(state.rpc.mock.calls.at(-1)?.[1]).toMatchObject({
      p_expected_cursor: 3,
      p_outcome: 'yield'
    })
  })
  it('blocks a changed environment before admitting evidence or advancing its cursor', async () => {
    state.identity.mockResolvedValue('replacement')
    expect(await runAddressIndexBatch()).toMatchObject({
      processed: 0,
      reason: 'environment-changed'
    })
    expect(state.write).not.toHaveBeenCalled()
    expect(state.rpc.mock.calls.at(-1)?.[1]).toMatchObject({
      p_expected_cursor: 0,
      p_outcome: 'environment-changed'
    })
  })
  it('does not advance missing evidence and excludes outgoing writes to a different contract', async () => {
    state.write.mockResolvedValueOnce({ status: 'pending' })
    expect(await runAddressIndexBatch()).toMatchObject({
      processed: 0,
      reason: 'evidence-unavailable'
    })
    state.write.mockResolvedValue({
      status: 'observed',
      environment: { identity: 'studionet:original' },
      evidence: { address: 'another-contract' }
    })
    expect(await runAddressIndexBatch()).toMatchObject({ processed: 2 })
    expect(
      state.rpc.mock.calls.filter((call) => call[0] === 'record_write_receipt_observation')
    ).toHaveLength(0)
  })
})
