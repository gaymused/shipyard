import { FAUCET_PUBLIC_DEFAULTS } from './public-policy'

export function checkedOwnershipMessage(value: unknown, wallet: string, requestId: string, origin: string, now = Date.now()) {
  if (!value || typeof value !== 'object') throw Error('Invalid ownership challenge.')
  const { challenge, message } = value as { challenge: Record<string, unknown>; message: unknown }
  if (!challenge || typeof challenge !== 'object' || Array.isArray(challenge) ||
    Object.keys(challenge).sort().join(',') !== 'accountDigest,expiresAt,ipDigest,issuedAt,nonce,policyDigest,requestId,wallet' ||
    challenge.wallet !== wallet.toLowerCase() || challenge.requestId !== requestId ||
    typeof challenge.nonce !== 'string' || !/^[a-f0-9-]{36}$/.test(challenge.nonce) ||
    !['accountDigest', 'ipDigest', 'policyDigest'].every(key => typeof challenge[key] === 'string' && /^0x[0-9a-f]{64}$/.test(challenge[key] as string)) ||
    typeof challenge.issuedAt !== 'number' || typeof challenge.expiresAt !== 'number' || !Number.isSafeInteger(challenge.issuedAt) ||
    !Number.isSafeInteger(challenge.expiresAt) || challenge.issuedAt > now || challenge.expiresAt <= now || challenge.expiresAt - challenge.issuedAt !== 300000)
    throw Error('Ownership challenge changed or expired.')
  const expected = `Shipyard faucet ownership\nOrigin: ${origin}\nChain: ${FAUCET_PUBLIC_DEFAULTS.chainId}\nGenesis: ${FAUCET_PUBLIC_DEFAULTS.genesisHash}\nChallenge: ${JSON.stringify(challenge)}`
  if (message !== expected) throw Error('Ownership message does not match this origin and wallet.')
  return { challenge, message: expected }
}
