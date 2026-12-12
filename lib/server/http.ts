export class RequestError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message)
  }
}

/** Bound bytes while reading, including requests without Content-Length. */
export async function readJsonBody(
  request: Request,
  limit = 65_536
): Promise<Record<string, unknown>> {
  const length = request.headers.get('content-length')
  if (length && (!/^\d+$/.test(length) || Number(length) > limit))
    throw new RequestError(413, 'The request is too large.')
  if (!request.body) throw new RequestError(400, 'A JSON request body is required.')
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) {
        await reader.cancel()
        throw new RequestError(413, 'The request is too large.')
      }
      chunks.push(value)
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
  try {
    const parsed: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      throw new Error('object required')
    return parsed as Record<string, unknown>
  } catch {
    throw new RequestError(400, 'The request must contain a valid JSON object.')
  }
}

export function safeRequestError(cause: unknown): { status: number; error: string } {
  return cause instanceof RequestError
    ? { status: cause.status, error: cause.message }
    : { status: 503, error: 'This service is temporarily unavailable. Retry later.' }
}
