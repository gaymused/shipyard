import { publicFaucetClaimHandler } from '@/lib/faucets/claim-route'
import { authenticatedFaucetApplicant } from '@/lib/faucets/public-service'
import { faucetGithubOrigin } from '@/lib/faucets/github-identity'
import { getClientIp, rateLimit } from '@/lib/ratelimit'

export const POST = publicFaucetClaimHandler({
  origin: faucetGithubOrigin,
  applicant: authenticatedFaucetApplicant,
  rateLimit: async request => {
    const client = await rateLimit(`faucet-claim:${getClientIp(request)}`, 4, 60, { requireDurable: true })
    return client.allowed ? rateLimit('faucet-claim:global', 30, 60, { requireDurable: true }) : client
  },
  // No production signer/canonical reader is independently qualified or funded.
  // Binding an operation requires a reviewed server host, not an environment flag.
  operation: async () => null,
})
