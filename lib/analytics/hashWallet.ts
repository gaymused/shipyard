import { createHash } from 'crypto'

// Pseudonymize an address; this is not anonymity. The owner has explicitly made
// operations analytics and its address-to-hash lookup public. FAILS CLOSED:
// returns null when ANALYTICS_SALT is not set, rather than using a known default
// salt (which: over public wallet addresses: would make the hash trivially
// reversible). Shared by the analytics ingest and the admin console's wallet
// search, so both derive the exact same hash for a given address.
export function hashWallet(wallet: string): string | null {
  const salt = process.env.ANALYTICS_SALT
  if (!salt) return null
  return createHash('sha256')
    .update(salt + wallet.toLowerCase())
    .digest('hex')
}

// A non-secret epoch fingerprints the configured salt without exposing it.
// Reports can identify a discontinuity if configuration changes. No salt is
// changed here and no historical hashes are rewritten or linked automatically.
export function walletHashEpoch(): string | null {
  const salt = process.env.ANALYTICS_SALT
  return salt
    ? createHash('sha256').update(`shipyard-analytics-epoch:${salt}`).digest('hex').slice(0, 16)
    : null
}
