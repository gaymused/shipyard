import { describe, expect, it } from 'vitest'
import { getWagmiConfig } from '@/lib/wagmi'

describe('wallet provider isolation', () => {
  it('keeps connection state and connector instances separate between providers', () => {
    const first = getWagmiConfig()
    const second = getWagmiConfig()
    const connector = first.connectors[0]
    first.setState((state) => ({
      ...state,
      current: connector.uid,
      status: 'connected',
      connections: new Map([[connector.uid, {
        accounts: ['0x1111111111111111111111111111111111111111'],
        chainId: first.chains[0].id,
        connector
      }]])
    }))
    expect(second.state.status).toBe('disconnected')
    expect(second.state.current).toBeNull()
    expect(second.state.connections.size).toBe(0)
    expect(second.connectors[0]).not.toBe(connector)
    expect(typeof second.connectors[0].disconnect).toBe('function')
  })
})
