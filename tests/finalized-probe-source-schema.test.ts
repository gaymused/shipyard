import { beforeEach, expect, it, vi } from 'vitest'
import { abi } from 'genlayer-js'
import { toHex } from 'viem'
import { readFinalizedProbe } from '@/lib/genlayer/finalized-read-probe-server'
import { NETWORKS } from '@/lib/genlayer/networks'
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/genlayer/rpc', async original => ({ ...await original<typeof import('@/lib/genlayer/rpc')>(), rpcRequest: rpc }))
// Public hash-pinned deployed test source. No signing identity or secret.
const code = "IyB7ICJEZXBlbmRzIjogInB5LWdlbmxheWVyOmt6eWJnOTV4MWduMjFkdzcybTdoeWcwbWFhYXAwNG40bng1NWo5eXQ2ZmtkcXh0ejZiejAiIH0KaW1wb3J0IGdlbmxheWVyIGFzIGdsCgoKY2xhc3MgUXVhbGlmaWNhdGlvblByb2JlKGdsLmNvbnRyYWN0LkNvbnRyYWN0KToKICAgIHZhbHVlOiBzdHIKCiAgICBkZWYgX19pbml0X18oc2VsZiwgdmFsdWU6IHN0cik6CiAgICAgICAgc2VsZi52YWx1ZSA9IHZhbHVlCgogICAgQGdsLnB1YmxpYy52aWV3CiAgICBkZWYgZ2V0X3ZhbHVlKHNlbGYpIC0+IHN0cjoKICAgICAgICByZXR1cm4gc2VsZi52YWx1ZQoKICAgIEBnbC5wdWJsaWMud3JpdGUKICAgIGRlZiBzZXRfdmFsdWUoc2VsZiwgdmFsdWU6IHN0cikgLT4gTm9uZToKICAgICAgICBzZWxmLnZhbHVlID0gdmFsdWUKCiAgICBAZ2wucHVibGljLndyaXRlCiAgICBkZWYgZmFpbChzZWxmKSAtPiBOb25lOgogICAgICAgIHJhaXNlIGdsLnZtLlVzZXJFcnJvcigiUXVhbGlmaWNhdGlvbiBmYWlsdXJlIHJlcXVlc3RlZCIpCg=="
const schema = { ctor: { kwparams: {}, params: [['value', 'string']] }, methods: {
  fail: { kwparams: {}, params: [], payable: false, readonly: false, ret: 'null' },
  get_value: { kwparams: {}, params: [], readonly: true, ret: 'string' },
  set_value: { kwparams: {}, params: [['value', 'string']], payable: false, readonly: false, ret: 'null' },
} }
let source: unknown, shape: unknown
beforeEach(() => {
  source = code; shape = structuredClone(schema); rpc.mockReset()
  rpc.mockImplementation(async (url: string, method: string) => {
    const clarke = url.includes('clarke')
    if (method === 'eth_chainId') return '0x107d'
    if (method === 'eth_getBlockByNumber') return { hash: NETWORKS['testnet-clarke'].genesisHash }
    if (method === 'gen_syncing') return { blocksBehind: 0 }
    if (method === 'gen_getContractCode') return source
    if (method === 'gen_getContractSchema') return shape
    if (method === 'gen_call') return toHex(abi.calldata.encode(clarke ? 'shipyard-clarke-written-v1' : 'shipyard-bradbury-probe-v1'))
    throw Error('Unexpected RPC')
  })
})
it.each(['testnet-clarke', 'testnet-bradbury'] as const)('returns only pinned finalized source and exact reviewed schema for %s', async network => {
  const result = await readFinalizedProbe(network, AbortSignal.timeout(1000))
  expect(result.schema).toEqual(schema)
  expect(result.source).toContain('get_value')
  expect(rpc).toHaveBeenCalledWith(expect.any(String), 'gen_getContractSchema', [{ code }], expect.any(AbortSignal))
})
it('rejects wrong source hash before schema compilation or getter access', async () => {
  source = btoa('unreviewed sibling source')
  await expect(readFinalizedProbe('testnet-clarke', AbortSignal.timeout(1000))).rejects.toThrow('identity')
  expect(rpc.mock.calls.some(call => call[1] === 'gen_getContractSchema' || call[1] === 'gen_call')).toBe(false)
})
it.each(['missing', 'extra', 'writable', 'oversized'])('rejects schema %s without calling the getter', async mutation => {
  if (mutation === 'missing') shape = { ctor: schema.ctor }
  if (mutation === 'extra') shape = { ...schema, extra: 'unreviewed' }
  if (mutation === 'writable') shape = { ...schema, methods: { ...schema.methods, get_value: { ...schema.methods.get_value, readonly: false } } }
  if (mutation === 'oversized') shape = { text: 'x'.repeat(4097) }
  await expect(readFinalizedProbe('testnet-clarke', AbortSignal.timeout(1000))).rejects.toThrow('schema')
  expect(rpc.mock.calls.some(call => call[1] === 'gen_call')).toBe(false)
})
it('rejects schema RPC errors and sibling getter values', async () => {
  rpc.mockImplementationOnce(async () => '0x107d').mockImplementationOnce(async () => ({ hash: NETWORKS['testnet-clarke'].genesisHash })).mockImplementationOnce(async () => ({ blocksBehind: 0 })).mockImplementationOnce(async () => code).mockImplementationOnce(async () => { throw Error('schema unavailable') })
  await expect(readFinalizedProbe('testnet-clarke', AbortSignal.timeout(1000))).rejects.toThrow()
  rpc.mockImplementation(async (_url, method) => method === 'eth_chainId' ? '0x107d' : method === 'eth_getBlockByNumber' ? { hash: NETWORKS['testnet-clarke'].genesisHash } : method === 'gen_syncing' ? { blocksBehind: 0 } : method === 'gen_getContractCode' ? code : method === 'gen_getContractSchema' ? schema : toHex(abi.calldata.encode('shipyard-bradbury-probe-v1')))
  await expect(readFinalizedProbe('testnet-clarke', AbortSignal.timeout(1000))).rejects.toThrow('unexpected result')
})
