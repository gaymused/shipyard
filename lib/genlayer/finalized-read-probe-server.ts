import 'server-only'
import { abi } from 'genlayer-js'
import { fromHex, sha256, zeroAddress } from 'viem'
import { finalizedProbeAddress, type ProbeDeployment } from './finalized-read-probes'
import { NETWORKS, TEST_DEPLOYMENT_NODE_URLS } from './networks'
import { record, rpcRequest } from './rpc'
import { decodeContractCode } from './code-bytes'

const reviewedSource = '0xd07fc7ae319625b94865b431e2d344879a303bbed222fe21e6fa62c49135fccd'
const reviewedSchema = { ctor: { kwparams: {}, params: [['value', 'string']] }, methods: {
  fail: { kwparams: {}, params: [], payable: false, readonly: false, ret: 'null' },
  get_value: { kwparams: {}, params: [], readonly: true, ret: 'string' },
  set_value: { kwparams: {}, params: [['value', 'string']], payable: false, readonly: false, ret: 'null' },
} }
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(',')}}`
  return JSON.stringify(value)
}
const expectedValues = {
  'testnet-clarke': 'shipyard-clarke-written-v1',
  'testnet-bradbury': 'shipyard-bradbury-probe-v1',
} as const

export async function readFinalizedProbe(network: ProbeDeployment, signal: AbortSignal) {
  const endpoint = TEST_DEPLOYMENT_NODE_URLS[network]
  const address = finalizedProbeAddress(network)
  const read = (method: string, params: unknown[] = []) => rpcRequest(endpoint, method, params, signal)
  const [chainId, genesis, sync, code] = await Promise.all([
    read('eth_chainId'), read('eth_getBlockByNumber', ['0x0', false]), read('gen_syncing'),
    read('gen_getContractCode', [{ address, status: 'finalized' }]),
  ])
  if (chainId !== '0x107d' || record(genesis).hash !== NETWORKS[network].genesisHash ||
      record(sync).blocksBehind !== 0 || typeof code !== 'string' || code.length > 2048 ||
      sha256(decodeContractCode(code)) !== reviewedSource)
    throw new Error('The finalized probe identity could not be verified.')
  // Schema compilation accepts only the already hash-pinned finalized source.
  const schema = await read('gen_getContractSchema', [{ code }])
  if (JSON.stringify(schema).length > 4096 || canonical(schema) !== canonical(reviewedSchema))
    throw new Error('The finalized probe schema could not be verified.')
  const source = new TextDecoder('utf-8', { fatal: true }).decode(decodeContractCode(code))
  const data = abi.transactions.serialize([abi.calldata.encode(abi.calldata.makeCalldataObject('get_value', [], {})), false])
  const raw = await read('gen_call', [{ type: 'read', to: address, from: zeroAddress, data, transaction_hash_variant: 'latest-final' }])
  const result = record(raw)
  const hex = typeof raw === 'string' ? raw : result.data
  if ((result.status !== undefined && record(result.status).code !== 0) || typeof hex !== 'string' || !/^(?:0x)?(?:[0-9a-f]{2}){1,256}$/i.test(hex))
    throw new Error('The finalized probe returned an invalid result.')
  const value = abi.calldata.decode(fromHex(`0x${hex.replace(/^0x/i, '')}`, 'bytes'))
  if (value !== expectedValues[network]) throw new Error('The finalized probe returned an unexpected result.')
  return { network, address, value, finality: 'finalized' as const, source, sourceHash: reviewedSource, schema: structuredClone(reviewedSchema) }
}
