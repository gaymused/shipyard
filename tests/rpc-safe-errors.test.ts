import { afterEach, describe, expect, it, vi } from 'vitest'
import { rpcRequest } from '@/lib/genlayer/rpc'

afterEach(() => vi.unstubAllGlobals())
describe('untrusted remote RPC errors', () => {
  it('preserves the machine code without exposing remote error text', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ error: { code: -32601, message: 'credential=secret internal host details' } }))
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
    vi.stubGlobal('fetch', async () => Response.json({ error: { code: 'synthetic-sensitive-provider-detail' } }))
    await expect(rpcRequest('https://rpc.example', 'test')).rejects.toMatchObject({ code: undefined })
  })
  it('preserves successful values and bounded local HTTP and envelope diagnostics', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ result: '0x01' }))
    expect(await rpcRequest('https://rpc.example', 'test')).toBe('0x01')
    vi.stubGlobal('fetch', async () => new Response('synthetic-sensitive-provider-detail', { status: 502 }))
    await expect(rpcRequest('https://rpc.example', 'test')).rejects.toThrow('RPC returned HTTP 502.')
    vi.stubGlobal('fetch', async () => Response.json([]))
    await expect(rpcRequest('https://rpc.example', 'test')).rejects.toThrow('RPC returned an invalid envelope.')
  })
})
