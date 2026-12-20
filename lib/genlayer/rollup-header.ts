import { keccak256, toHex, toRlp, type Hex } from 'viem'

function bytes(value: unknown, size: number): Hex {
  if (typeof value !== 'string' || !new RegExp(`^0x[0-9a-f]{${size * 2}}$`, 'i').test(value))
    throw new Error('Invalid execution header field.')
  return value as Hex
}

function quantity(value: unknown): Hex {
  if (typeof value !== 'string' || !/^0x(?:0|[1-9a-f][0-9a-f]{0,63})$/i.test(value))
    throw new Error('Invalid execution header quantity.')
  const integer = BigInt(value)
  return integer === 0n ? '0x' : toHex(integer)
}

/** Reconstruct the canonical Nitro execution header from the actual RPC fields.
 * A claimed block hash alone does not authenticate its state root. */
export function hashExecutionHeader(block: Record<string, unknown>): Hex {
  const values: Hex[] = [bytes(block.parentHash, 32), bytes(block.sha3Uncles, 32), bytes(block.miner, 20),
    bytes(block.stateRoot, 32), bytes(block.transactionsRoot, 32), bytes(block.receiptsRoot, 32), bytes(block.logsBloom, 256),
    quantity(block.difficulty), quantity(block.number), quantity(block.gasLimit), quantity(block.gasUsed), quantity(block.timestamp),
    bytes(block.extraData, 32), bytes(block.mixHash, 32), bytes(block.nonce, 8), quantity(block.baseFeePerGas)]
  const optional = [block.withdrawalsRoot == null ? null : bytes(block.withdrawalsRoot, 32),
    block.blobGasUsed == null ? null : quantity(block.blobGasUsed), block.excessBlobGas == null ? null : quantity(block.excessBlobGas),
    block.parentBeaconBlockRoot == null ? null : bytes(block.parentBeaconBlockRoot, 32), block.requestsHash == null ? null : bytes(block.requestsHash, 32)]
  let missing = false
  for (const field of optional) {
    if (field === null) missing = true
    else {
      if (missing) throw new Error('Incomplete optional execution header fields.')
      values.push(field)
    }
  }
  return keccak256(toRlp(values))
}
