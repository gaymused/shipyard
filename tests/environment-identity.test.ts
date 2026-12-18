import { afterEach, describe, expect, it, vi } from 'vitest'
import { sha256, toHex } from 'viem'
import { NETWORKS } from '@/lib/genlayer/networks'
const state = vi.hoisted(() => ({ genesis: '0x' + '1'.repeat(64) }))
vi.mock('@/lib/genlayer/rpc', async (original) => ({
  ...(await original<typeof import('@/lib/genlayer/rpc')>()),
  rpcRequest: async () => ({ hash: state.genesis })
}))
vi.mock('@/lib/genlayer/capabilities', async (original) => ({
  ...(await original<typeof import('@/lib/genlayer/capabilities')>()),
  verifyNetwork: async () => ({ networkId: 'studionet', deploymentId: 'studionet:consensus-v0.6', chainId: 61999, deploymentFingerprint: 'verified-deployment' })
}))
import {
  environmentIdentity,
  readEnvironmentIdentity,
  assertEnvironmentIdentity
} from '@/lib/genlayer/environment'
afterEach(() => {
  state.genesis = '0x' + '1'.repeat(64)
})
describe('environment identity across temporary-runtime resets', () => {
  it('retains the exact existing receipt-record identity framing', () => {
    const expected =
      'studionet:' +
      sha256(toHex(`${NETWORKS.studionet.deploymentId}\nverified-deployment\n${state.genesis}`))
    expect(
      environmentIdentity(
        'studionet',
        'verified-deployment',
        state.genesis.toUpperCase().replace('0X', '0x')
      )
    ).toBe(expected)
  })
  it('refuses missing or malformed genesis evidence', () => {
    expect(() => environmentIdentity('studionet', 'verified-deployment', '0x1')).toThrow(/genesis/)
  })
  it('blocks a bound action after the observed runtime resets', async () => {
    const original = await readEnvironmentIdentity('studionet')
    await expect(assertEnvironmentIdentity('studionet', original)).resolves.toBeUndefined()
    state.genesis = '0x' + '2'.repeat(64)
    await expect(assertEnvironmentIdentity('studionet', original)).rejects.toThrow(
      /changed or reset/
    )
  })
})
