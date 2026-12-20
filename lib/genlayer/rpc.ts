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
  signal?: AbortSignal,
  headers: Readonly<Record<string, string>> = {}
): Promise<unknown> {
  if (!url) throw new Error('This environment has no configured Intelligent Contract RPC.')
  let response: Response
  try {
    response = await fetch(url, {
    method: 'POST',
    redirect: 'error',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(12_000)])
      : AbortSignal.timeout(12_000),
    })
  } catch {
    throw new RpcError('RPC transport failed. Retry when the endpoint is available.')
  }
  if (!response.ok)
    throw new RpcError(
      `RPC returned HTTP ${response.status}. Retry when the endpoint is available.`
    )
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  try {
    reader = response.body?.getReader()
  } catch {
    throw new RpcError('RPC response could not be read. Retry when the endpoint is available.')
  }
  if (!reader) throw new RpcError('RPC returned an empty response.')
  let text = '',
    size = 0
  const decoder = new TextDecoder()
  try {
    while (true) {
      let chunk: ReadableStreamReadResult<Uint8Array>
      try {
        chunk = await reader.read()
      } catch {
        throw new RpcError('RPC response could not be read. Retry when the endpoint is available.')
      }
      const { value, done } = chunk
      if (done) break
      size += value.length
      if (size > 1_048_576) throw new RpcError('RPC response exceeded the supported size.')
      text += decoder.decode(value, { stream: true })
    }
    text += decoder.decode()
  } finally {
    await reader.cancel().catch(() => {})
  }
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    throw new RpcError('RPC returned invalid JSON.')
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new RpcError('RPC returned an invalid envelope.')
  const envelope = body as { jsonrpc?: unknown; id?: unknown; error?: unknown; result?: unknown }
  const hasError = Object.hasOwn(envelope, 'error'), hasResult = Object.hasOwn(envelope, 'result')
  if (envelope.jsonrpc !== '2.0' || envelope.id !== 1 || hasError === hasResult ||
      (hasError && (!envelope.error || typeof envelope.error !== 'object' || Array.isArray(envelope.error))))
    throw new RpcError('RPC returned an invalid envelope.')
  if (hasError) {
    const remoteCode = record(envelope.error).code
    const code = typeof remoteCode === 'number' && Number.isSafeInteger(remoteCode) ? remoteCode : undefined
    throw new RpcError('RPC request failed. Retry when the endpoint is available.', code)
  }
  return envelope.result
}

export function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}
