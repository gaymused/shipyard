/** Bound server-side API responses before parsing or retaining their payload. */
export function boundedFetch(limit = 2_097_152, timeoutMs = 10_000): typeof fetch {
  return async (input, init) => {
    const original = init?.signal ?? (input instanceof Request ? input.signal : undefined)
    const signal = original
      ? AbortSignal.any([original, AbortSignal.timeout(timeoutMs)])
      : AbortSignal.timeout(timeoutMs)
    const response = await fetch(input, { ...init, signal })
    if (!response.body || [204, 205, 304].includes(response.status)) return response
    const declared = response.headers.get('content-length')
    if (declared && Number(declared) > limit) {
      await response.body.cancel()
      throw new Error('The upstream response exceeds the supported size.')
    }
    const reader = response.body.getReader(),
      chunks: Uint8Array[] = []
    let size = 0
    try {
      for (;;) {
        const next = await reader.read()
        if (next.done) break
        size += next.value.byteLength
        if (size > limit) {
          await reader.cancel()
          throw new Error('The upstream response exceeds the supported size.')
        }
        chunks.push(next.value)
      }
    } finally {
      reader.releaseLock()
    }
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }
    const headers = new Headers(response.headers)
    for (const name of ['content-encoding', 'transfer-encoding', 'content-length'])
      headers.delete(name)
    return new Response(bytes, {
      status: response.status,
      statusText: response.statusText,
      headers,
    })
  }
}
