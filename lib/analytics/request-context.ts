/** Coarse dimensions only. Never retain raw user agents, IPs, or precise location. */
export function analyticsRequestContext(request: Request & { cf?: { country?: unknown } }, hosted: boolean) {
  const agent = request.headers.get('user-agent') || ''
  const countryValue = hosted ? request.cf?.country ?? request.headers.get('cf-ipcountry') : null
  const country = typeof countryValue === 'string' && /^[A-Z]{2}$/.test(countryValue) && countryValue !== 'XX' ? countryValue : 'unknown'
  const device = !agent ? 'unknown' : /bot|crawler|spider|headless/i.test(agent) ? 'automated' : /iPad|Tablet/i.test(agent) ? 'tablet' : /Mobile|iPhone|Android/i.test(agent) ? 'mobile' : 'desktop'
  const browser = !agent ? 'unknown' : /Edg(?:e|A|iOS)?\//.test(agent) ? 'Edge' : /(?:Firefox|FxiOS)\//.test(agent) ? 'Firefox' : /(?:Chrome|CriOS)\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : 'Other'
  return { country, device, browser }
}
