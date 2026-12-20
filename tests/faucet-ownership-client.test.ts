import { expect, it } from 'vitest'
import { checkedOwnershipMessage } from '@/lib/faucets/ownership-client'
import { FAUCET_PUBLIC_DEFAULTS } from '@/lib/faucets/public-policy'
const wallet = `0x${'1'.repeat(40)}`, requestId = 'synthetic-request-001', origin = 'https://example.test'
function fixture() {
  const challenge = { wallet, requestId, nonce: '11111111-1111-4111-8111-111111111111', accountDigest: `0x${'a'.repeat(64)}`, ipDigest: `0x${'b'.repeat(64)}`, policyDigest: `0x${'c'.repeat(64)}`, issuedAt: 1000, expiresAt: 301000 }
  const message = `Shipyard faucet ownership\nOrigin: ${origin}\nChain: ${FAUCET_PUBLIC_DEFAULTS.chainId}\nGenesis: ${FAUCET_PUBLIC_DEFAULTS.genesisHash}\nChallenge: ${JSON.stringify(challenge)}`
  return { challenge, message }
}
it('permits only the exact fresh wallet ownership message for the configured chain and genesis', () => {
  const value = fixture()
  expect(checkedOwnershipMessage(value, wallet, requestId, origin, 2000)).toEqual(value)
})
it.each(['wallet', 'request', 'origin', 'expiry', 'future', 'message', 'extra', 'chain'])('rejects altered %s before requesting a wallet signature', reason => {
  const value = fixture()
  if (reason === 'wallet') value.challenge.wallet = `0x${'2'.repeat(40)}`
  if (reason === 'request') value.challenge.requestId = 'substitute-request-01'
  if (reason === 'expiry') value.challenge.expiresAt = 2000
  if (reason === 'future') value.challenge.issuedAt = 3000
  if (reason === 'message') value.message = 'Sign an unrelated operation'
  if (reason === 'extra') Object.assign(value.challenge, { transaction: 'unexpected' })
  if (reason === 'chain') value.message = value.message.replace('Chain: 4221', 'Chain: 1')
  expect(() => checkedOwnershipMessage(value, wallet, requestId, reason === 'origin' ? 'https://foreign.test' : origin, 2000)).toThrow()
})
