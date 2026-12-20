import { afterEach, describe, expect, it, vi } from 'vitest'
import { readConfiguredNode } from '@/lib/genlayer/server-provider'

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })
describe('server-only read connections', () => {
  it('uses approved private configuration without disclosing it or following redirects', async () => {
    vi.stubEnv('SHIPYARD_CLARKE_NODE_URL', 'https://provider.example/private?key=synthetic')
    vi.stubEnv('SHIPYARD_NODE_ALLOWED_HOSTS', 'provider.example')
    vi.stubEnv('SHIPYARD_NODE_EGRESS_QUALIFIED', 'true')
    vi.stubEnv('SHIPYARD_CLARKE_NODE_TOKEN', 'test-token')
    const fetcher = vi.fn(async () => Response.json({ jsonrpc: '2.0', id: 1, result: '0x107d' }))
    vi.stubGlobal('fetch', fetcher)
    expect(await readConfiguredNode('testnet-clarke', 'eth_chainId')).toBe('0x107d')
    expect(fetcher).toHaveBeenCalledWith('https://provider.example/private?key=synthetic', expect.objectContaining({
      redirect: 'error', headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' }
    }))
  })
  it('rejects unapproved hosts, embedded credentials and local destinations', async () => {
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher)
    for (const url of ['https://unknown.example', 'https://user:pass@rpc.clarke.genlayer.com', 'http://rpc.clarke.genlayer.com', 'https://localhost']) {
      vi.stubEnv('SHIPYARD_CLARKE_NODE_URL', url)
      await expect(readConfiguredNode('testnet-clarke', 'eth_chainId')).rejects.toThrow('Node connection is unavailable.')
    }
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('requires qualified egress for custom hosts and never permits IP literals', async () => {
    const fetcher = vi.fn()
    vi.stubGlobal('fetch', fetcher)
    vi.stubEnv('SHIPYARD_CLARKE_NODE_URL', 'https://provider.example')
    vi.stubEnv('SHIPYARD_NODE_ALLOWED_HOSTS', 'provider.example,0.0.0.0,100.64.0.1,198.18.0.1')
    vi.stubEnv('SHIPYARD_NODE_EGRESS_QUALIFIED', 'false')
    await expect(readConfiguredNode('testnet-clarke', 'eth_chainId')).rejects.toThrow('Node connection is unavailable.')

    vi.stubEnv('SHIPYARD_NODE_EGRESS_QUALIFIED', 'true')
    for (const host of ['0.0.0.0', '100.64.0.1', '198.18.0.1']) {
      vi.stubEnv('SHIPYARD_CLARKE_NODE_URL', `https://${host}`)
      await expect(readConfiguredNode('testnet-clarke', 'eth_chainId')).rejects.toThrow('Node connection is unavailable.')
    }
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('has no signing, broadcast or Mainnet fallback', async () => {
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher)
    for (const method of ['eth_sendRawTransaction', 'eth_sendTransaction', 'personal_sign', 'gen_writeContract', 'sim_fundAccount'])
      await expect(readConfiguredNode('testnet-clarke', method)).rejects.toThrow('read methods only')
    await expect(readConfiguredNode('genlayer-mainnet' as never, 'eth_chainId')).rejects.toThrow('Unsupported node')
    expect(fetcher).not.toHaveBeenCalled()
  })
})
