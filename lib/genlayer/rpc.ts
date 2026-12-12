export class RpcError extends Error {
  constructor(
    message: string,
    readonly code?: number
  ) {
    super(message)
    this.name = 'RpcError'
  }
}

export async function rpcRequest(
  url: string,
  method: string,
  params: unknown[] = [],
  signal?: AbortSignal
): Promise<unknown> {
  if (!url) throw new Error('This environment has no configured Intelligent Contract RPC.')
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(12_000)])
      : AbortSignal.timeout(12_000),
  })
  if (!response.ok)
    throw new RpcError(
      `RPC returned HTTP ${response.status}. Retry when the endpoint is available.`
    )
  const reader = response.body?.getReader()
  if (!reader) throw new RpcError('RPC returned an empty response.')
  let text = '',
    size = 0
  const decoder = new TextDecoder()
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.length
      if (size > 1_048_576) throw new RpcError('RPC response exceeded the supported size.')
      text += decoder.decode(value, { stream: true })
    }
    text += decoder.decode()
  } finally {
    await reader.cancel().catch(() => {})
  }
  const body: unknown = JSON.parse(text)
  if (!body || typeof body !== 'object') throw new RpcError('RPC returned an invalid envelope.')
  const envelope = body as { error?: { code?: number; message?: string }; result?: unknown }
  if (envelope.error)
    throw new RpcError(envelope.error.message ?? 'RPC request failed.', envelope.error.code)
  if (!Object.hasOwn(envelope, 'result'))
    throw new RpcError('RPC response did not contain a result.')
  return envelope.result
}

export function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}
