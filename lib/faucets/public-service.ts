import 'server-only'
import { cookies } from 'next/headers'
import { getRedis } from '@/lib/redis'
import { getSession } from '@/lib/auth/session'
import { consumePublicFaucetAdmission } from './public-admission'
import { FAUCET_GITHUB_COOKIE, readFaucetGithubSession, faucetGithubOrigin } from './github-identity'
import { publicFaucetReservations, type VerifiedFaucetApplicant } from './public-reservations'

export async function authenticatedFaucetApplicant(): Promise<VerifiedFaucetApplicant | null> {
  const token = (await cookies()).get(FAUCET_GITHUB_COOKIE)?.value
  const [github, wallet] = await Promise.all([token ? readFaucetGithubSession(token) : null, getSession()])
  if (!github || !wallet || wallet.verification !== 'eoa') return null
  return { ...github, wallet: wallet.address }
}

/** Read access never permits payout execution or initializes missing storage. */
export function publicFaucetReadService() {
  if (process.env.SHIPYARD_PUBLIC_FAUCET_JOURNAL_VERIFIED !== 'true') return null
  const redis = getRedis()
  return redis ? publicFaucetReservations(redis, {
    authorizeApplicant: authenticatedFaucetApplicant, authorizeOperator: async () => null,
    executionQualified: async () => false,
  }) : null
}

/** Reservation authorization is stricter than read-only personal-history authentication. */
export async function authorizePublicFaucetClaim(proof: unknown, reservationId?: string): Promise<VerifiedFaucetApplicant | null> {
  if (!reservationId || !proof || typeof proof !== 'object' || Object.keys(proof).length !== 1 || !('requestId' in proof) || typeof proof.requestId !== 'string' || proof.requestId !== reservationId) return null
  const identity = await authenticatedFaucetApplicant(), redis = getRedis()
  return identity && redis && await consumePublicFaucetAdmission(redis, proof.requestId, identity, faucetGithubOrigin()) ? identity : null
}
