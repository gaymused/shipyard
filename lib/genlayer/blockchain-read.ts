import 'server-only'
import { isAddress } from 'viem'
import { BLOCKCHAINS, isBlockchainId } from './networks'
import { record, rpcRequest } from './rpc'
import { hashExecutionHeader } from './rollup-header'

export const READ_TTL_MS = 30_000
function quantity(value: unknown): string {
  if (typeof value !== 'string' || !/^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(value) || value.length > 66)
    throw new Error('Invalid blockchain quantity.')
  return BigInt(value).toString()
}
export async function readBlockchainNetwork(id: unknown, address?: string, signal?: AbortSignal) {
  if (!isBlockchainId(id) || (address !== undefined && !isAddress(address)))
    throw new Error('Invalid blockchain read request.')
  const chain = BLOCKCHAINS[id]
  const abort = signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000)
  const call = (method: string, params: unknown[]) => rpcRequest(chain.rpcUrl, method, params, abort)
  const anchor = chain.settlementCheckpoint
  const [identity, genesis, height, checkpoint] = await Promise.all([
    call('eth_chainId', []), call('eth_getBlockByNumber', ['0x0', false]), call('eth_blockNumber', []),
    anchor ? call('eth_getBlockByNumber', [anchor.height, false]) : null,
  ])
  if (quantity(identity) !== String(chain.chainId) || record(genesis).hash !== chain.genesisHash)
    throw new Error('Blockchain identity could not be verified.')
  const blockNumber = quantity(height)
  if (anchor) {
    const observed = record(checkpoint)
    let reconstructedHash: string | undefined
    try { reconstructedHash = hashExecutionHeader(observed) } catch { /* Invalid or unsupported header fails closed below. */ }
    if (observed.number !== anchor.height || observed.hash !== anchor.hash || reconstructedHash !== anchor.hash ||
        observed.sendRoot !== anchor.sendRoot || observed.extraData !== anchor.sendRoot || BigInt(blockNumber) < BigInt(anchor.height))
      throw new Error('Blockchain settlement checkpoint could not be verified.')
  }
  const block = record(await call('eth_getBlockByNumber', [height, false]))
  if (quantity(block.number) !== blockNumber || typeof block.hash !== 'string' ||
      !/^0x[0-9a-f]{64}$/i.test(block.hash) || /^0x0{64}$/i.test(block.hash))
    throw new Error('Block identity could not be verified.')
  const timestamp = Number(quantity(block.timestamp)) * 1000
  const now = Date.now()
  if (!Number.isSafeInteger(timestamp) || timestamp > now + 120_000 || timestamp < now - 300_000)
    throw new Error('Blockchain head is not fresh.')
  const balanceBaseUnits = address ? quantity(await call('eth_getBalance', [address, height])) : undefined
  if (address) {
    const confirmation = record(await call('eth_getBlockByNumber', [height, false]))
    if (confirmation.hash !== block.hash || confirmation.number !== height)
      throw new Error('Blockchain snapshot changed during the read.')
  }
  return {
    blockchainId: id, chainId: chain.chainId, blockNumber, blockHash: block.hash,
    checkedAt: new Date(now).toISOString(), expiresAt: new Date(now + READ_TTL_MS).toISOString(),
    status: 'observed' as const, genesisProvenance: chain.genesisProvenance,
    independentlyVerified: false, executionEnabled: false, address, balanceBaseUnits,
    nativeCurrency: chain.nativeCurrency,
  }
}
