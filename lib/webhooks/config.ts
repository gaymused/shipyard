import 'server-only'
import { receiverOrigins } from './security'

export function webhookConfiguration() {
  try {
    if (process.env.WEBHOOK_DELIVERY_ENABLED !== 'true') return null
    const master = process.env.WEBHOOK_ENCRYPTION_KEY ?? ''
    if (!/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(master)) return null
    return { master, origins: receiverOrigins(process.env.WEBHOOK_ALLOWED_ORIGINS ?? '') }
  } catch {
    return null
  }
}
