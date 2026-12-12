/** Next's standalone server can use its bind address in request.url. In that
 * case use the HTTP Host authority, never the caller's Origin or forwarding
 * headers. Browsers set Host to the actual destination of their request. */
export function requestOrigin(request: Pick<Request, 'url' | 'headers'>): string {
  const url = new URL(request.url)
  if (!['0.0.0.0', '[::]'].includes(url.hostname)) return url.origin
  const host = request.headers.get('host')
  if (!host || /[\s\\/@?#]/.test(host)) return url.origin
  try {
    const external = new URL(`${url.protocol}//${host}`)
    if (external.host.toLowerCase() !== host.toLowerCase()) return url.origin
    return external.origin
  } catch {
    return url.origin
  }
}
