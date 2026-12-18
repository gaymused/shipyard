/** Next's standalone server can use its bind address or normalize a loopback
 * hostname in request.url. Use the HTTP Host authority in those cases without
 * trusting the caller's Origin or forwarding headers. */
export function requestOrigin(request: Pick<Request, 'url' | 'headers'>): string {
  const url = new URL(request.url)
  const bindAddress = ['0.0.0.0', '[::]'].includes(url.hostname)
  const loopback = ['localhost', '127.0.0.1', '[::1]']
  if (!bindAddress && !loopback.includes(url.hostname)) return url.origin
  const host = request.headers.get('host')
  if (!host || /[\s\\/@?#]/.test(host)) return url.origin
  try {
    const external = new URL(`${url.protocol}//${host}`)
    if (external.host.toLowerCase() !== host.toLowerCase()) return url.origin
    if (!bindAddress && (!loopback.includes(external.hostname) || external.port !== url.port)) return url.origin
    return external.origin
  } catch {
    return url.origin
  }
}
