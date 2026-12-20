import { afterEach, describe, expect, it, vi } from 'vitest'
import { rpcRequest } from '@/lib/genlayer/rpc'

afterEach(() => vi.unstubAllGlobals())
describe('untrusted remote RPC errors', () => {
  it('preserves the machine code without exposing remote error text', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ jsonrpc: '2.0', id: 1, error: { code: -32601, message: 'credential=secret internal host details' } }))
    await expect(rpcRequest('https://rpc.example', 'test')).rejects.toMatchObject({
      code: -32601, message: 'RPC request failed. Retry when the endpoint is available.'
    })
  })
  it('replaces malformed response text and transport errors with local messages', async () => {
    vi.stubGlobal('fetch', async () => new Response('synthetic-sensitive-provider-detail'))
    await expect(rpcRequest('https://rpc.example', 'test')).rejects.toMatchObject({
      name: 'RpcError', message: 'RPC returned invalid JSON.'
    })
    vi.stubGlobal('fetch', async () => { throw new Error('synthetic-sensitive-provider-detail') })
    await expect(rpcRequest('https://rpc.example', 'test')).rejects.toMatchObject({
      name: 'RpcError', message: 'RPC transport failed. Retry when the endpoint is available.'
    })
  })
  it('sanitizes a response stream failure and rejects nonnumeric machine codes', async () => {
    vi.stubGlobal('fetch', async () => new Response(new ReadableStream({
      start(controller) { controller.error(new Error('synthetic-sensitive-provider-detail')) }
    })))
    await expect(rpcRequest('https://rpc.example', 'test')).rejects.toMatchObject({
      name: 'RpcError', message: 'RPC response could not be read. Retry when the endpoint is available.'
    })
    vi.stubGlobal('fetch', async () => Response.json({ jsonrpc: '2.0', id: 1, error: { code: 'synthetic-sensitive-provider-detail' } }))
    await expect(rpcRequest('https://rpc.example', 'test')).rejects.toMatchObject({ code: undefined })
  })
  it('preserves successful values and bounded local HTTP and envelope diagnostics', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ jsonrpc: '2.0', id: 1, result: '0x01' }))
    expect(await rpcRequest('https://rpc.example', 'test')).toBe('0x01')
    vi.stubGlobal('fetch', async () => new Response('synthetic-sensitive-provider-detail', { status: 502 }))
    await expect(rpcRequest('https://rpc.example', 'test')).rejects.toThrow('RPC returned HTTP 502.')
    vi.stubGlobal('fetch', async () => Response.json([]))
    await expect(rpcRequest('https://rpc.example', 'test')).rejects.toThrow('RPC returned an invalid envelope.')
  })
  it.each([
    { jsonrpc: '2.0', id: 2, result: '0x01' },
    { jsonrpc: '2.0', id: '1', result: '0x01' },
    { jsonrpc: '2.0', id: null, result: '0x01' },
    { jsonrpc: '1.0', id: 1, result: '0x01' },
    { id: 1, result: '0x01' },
    { jsonrpc: '2.0', result: '0x01' },
    { jsonrpc: '2.0', id: 1, result: '0x01', error: { code: -32601 } },
    { jsonrpc: '2.0', id: 1, error: null },
    { jsonrpc: '2.0', id: 1, error: [] },
    { jsonrpc: '2.0', id: 1, error: 'synthetic-sensitive-provider-detail' },
    { jsonrpc: '2.0', id: 1 },
  ])('rejects unbound or ambiguous response envelopes before consuming their results', async value => {
    vi.stubGlobal('fetch', async () => Response.json(value))
    await expect(rpcRequest('https://rpc.example', 'test')).rejects.toMatchObject({
      name: 'RpcError', message: 'RPC returned an invalid envelope.', code: undefined,
    })
  })
  it('preserves a correctly bound null result and never follows a redirect', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ jsonrpc: '2.0', id: 1, result: null }))
    vi.stubGlobal('fetch', fetcher)
    expect(await rpcRequest('https://rpc.example', 'test')).toBeNull()
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ redirect: 'error' })
  })
})
