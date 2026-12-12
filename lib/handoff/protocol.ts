import type { NetworkId } from '@/types'
import { isAddress } from 'viem'
import { isNetworkId } from '@/lib/genlayer/networks'

// ─── Handoff protocol ──────────────────────────────────────────────────────────
// Shared by the /handoff page (browser) and /api/handoff/result (server). Pure TS: // no client-only imports: so both sides agree on the wire format. See SPEC.md §12.
//
// The handoff lets a CLI agent trigger a real wallet popup (deploy/write/verify) and
// resume with the outcome. Only PUBLIC outcomes (tx hash, contract address, booleans)
// ever cross this boundary: never a key, seed, or signature.

export const HANDOFF_VERSION = 1

export type HandoffAction = 'deploy' | 'write' | 'verify'

export type HandoffErrorCode =
  | 'user_rejected'
  | 'wrong_network'
  | 'insufficient_funds'
  | 'validation'
  | 'tx_failed'
  | 'not_authenticated'
  | 'internal'

export interface DeployResultPayload {
  contractAddress: string
  txHash: string
  network: NetworkId
  contractName?: string
  // true when the tx was submitted but finalization couldn't be confirmed in time
  // (mirrors lib/genlayer/deploy.ts): the CLI still has the hash.
  pending?: boolean
  outcome?: 'finalized' | 'pending'
}

export interface WriteResultPayload {
  outcome?: 'finalized' | 'pending' | 'failed'
  txHash: string
  network: NetworkId
}

export interface VerifyResultPayload {
  verified: boolean
  attributed: boolean
}

export type HandoffResult = DeployResultPayload | WriteResultPayload | VerifyResultPayload

export interface HandoffEnvelope {
  v: number
  state: string
  action: HandoffAction
  ok: boolean
  result?: HandoffResult
  error?: { code: HandoffErrorCode; message: string }
}

// ─── State token bounds (defense against junk keys) ─────────────────────────────
// CLI generates ≥128-bit base64url (~22 chars). Accept a generous range.
const STATE_MIN = 16
const STATE_MAX = 512

export function isValidState(state: unknown): state is string {
  return typeof state === 'string' && state.length >= STATE_MIN && state.length <= STATE_MAX
}

// ─── base64url envelope encoding (UTF-8 safe, works server + browser) ───────────

export function encodeEnvelope(env: HandoffEnvelope): string {
  const json = JSON.stringify(env)
  const b64 =
    typeof Buffer !== 'undefined'
      ? Buffer.from(json, 'utf-8').toString('base64')
      : btoa(String.fromCharCode(...new TextEncoder().encode(json)))
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function decodeEnvelope(payload: string): HandoffEnvelope | null {
  try {
    if (payload.length > 16384 || !/^[A-Za-z0-9_-]+$/.test(payload)) return null
    const b64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    let json: string
    if (typeof Buffer !== 'undefined') {
      json = Buffer.from(b64, 'base64').toString('utf-8')
    } else {
      const bin = atob(b64)
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
      json = new TextDecoder().decode(bytes)
    }
    const parsed: unknown = JSON.parse(json)
    return validEnvelope(parsed) ? parsed : null
  } catch {
    return null
  }
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function keys(value: Record<string, unknown>, allowed: string[]) {
  return Object.keys(value).every((key) => allowed.includes(key))
}
/** Only explicit public result fields cross the relay boundary. */
export function validEnvelope(value: unknown): value is HandoffEnvelope {
  if (
    !object(value) ||
    !keys(value, ['v', 'state', 'action', 'ok', 'result', 'error']) ||
    value.v !== HANDOFF_VERSION ||
    !isValidState(value.state) ||
    !['deploy', 'write', 'verify'].includes(String(value.action)) ||
    typeof value.ok !== 'boolean'
  )
    return false
  if (
    value.error !== undefined &&
    (!object(value.error) ||
      !keys(value.error, ['code', 'message']) ||
      ![
        'user_rejected',
        'wrong_network',
        'insufficient_funds',
        'validation',
        'tx_failed',
        'not_authenticated',
        'internal'
      ].includes(String(value.error.code)) ||
      typeof value.error.message !== 'string' ||
      value.error.message.length > 3000)
  )
    return false
  if (value.result === undefined) return !value.ok && value.error !== undefined
  const result = value.result
  if (!object(result)) return false
  if (value.action === 'verify')
    return (
      keys(result, ['verified', 'attributed']) &&
      typeof result.verified === 'boolean' &&
      typeof result.attributed === 'boolean'
    )
  if (
    !keys(
      result,
      value.action === 'deploy'
        ? ['contractAddress', 'txHash', 'network', 'contractName', 'pending', 'outcome']
        : ['txHash', 'network', 'outcome']
    )
  )
    return false
  if (
    typeof result.txHash !== 'string' ||
    !/^0x[0-9a-f]{64}$/i.test(result.txHash) ||
    !isNetworkId(result.network)
  )
    return false
  if (value.action === 'deploy') {
    if (
      result.contractAddress !== undefined &&
      (typeof result.contractAddress !== 'string' || !isAddress(result.contractAddress))
    )
      return false
    if (
      result.contractName !== undefined &&
      (typeof result.contractName !== 'string' || !/^[A-Za-z_]\w{0,99}$/.test(result.contractName))
    )
      return false
    if (result.pending !== undefined && typeof result.pending !== 'boolean') return false
    if (result.outcome !== undefined && !['finalized', 'pending'].includes(String(result.outcome)))
      return false
  } else if (
    result.outcome !== undefined &&
    !['finalized', 'pending', 'failed'].includes(String(result.outcome))
  )
    return false
  return value.ok || value.error !== undefined
}

// ─── Callback validation (SECURITY: SPEC.md §12.4 #2) ──────────────────────────
// Only loopback callbacks are allowed. This blocks `?callback=https://evil.com` from
// turning a signed-in user's browser into an open-redirect / exfil vector.

export function isLoopbackCallback(raw: string): boolean {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return false
  }
  if (u.protocol !== 'http:' || u.username || u.password || u.hash) return false
  const host = u.hostname
  return host === '127.0.0.1' || host === '::1' || host === '[::1]' || host === 'localhost'
}
