import { describe, expect, it } from 'vitest'
import { readBlockchainNetwork } from '@/lib/genlayer/blockchain-read'
import { BLOCKCHAINS } from '@/lib/genlayer/networks'

// Standard read-only calls on the fixed chain RPCs. No wallet or configured credentials.
describe.runIf(process.env.SHIPYARD_LIVE_BLOCKCHAIN_READS === '1')('public blockchain observations', () => {
  for (const id of ['genlayer-testnet', 'genlayer-mainnet'] as const) {
    it(`validates a fresh ${id} snapshot and returns exact base units`, async () => {
      const observation = await readBlockchainNetwork(id, '0x0000000000000000000000000000000000000000')
      expect(observation.blockchainId).toBe(id)
      expect(observation.chainId).toBe(BLOCKCHAINS[id].chainId)
      expect(observation.balanceBaseUnits).toMatch(/^(0|[1-9][0-9]*)$/)
      expect(observation.independentlyVerified).toBe(false)
      expect(observation.executionEnabled).toBe(false)
      expect(Date.parse(observation.expiresAt)).toBeGreaterThan(Date.now())
    }, 15_000)
  }
})
