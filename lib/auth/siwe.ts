import { isAddress } from 'viem'
import { parseSiweMessage } from 'viem/siwe'

export function validateSignInMessage(
  message: string,
  nonce: string,
  origin: string,
  now = Date.now()
) {
  if (message.length > 8192) throw new Error('The sign-in message is too large.')
  const fields = parseSiweMessage(message)
  const target = new URL(origin)
  if (!fields.address || !isAddress(fields.address) || fields.version !== '1')
    throw new Error('The sign-in message requires a valid address and version 1.')
  if (!fields.nonce || !/^[a-zA-Z0-9]{8,256}$/.test(fields.nonce) || fields.nonce !== nonce)
    throw new Error('The sign-in nonce does not match the issued challenge.')
  if (
    fields.domain !== target.host ||
    !fields.uri ||
    ![target.origin, `${target.origin}/`].includes(fields.uri)
  )
    throw new Error('The sign-in domain and URI must match this application.')
  if (!Number.isSafeInteger(fields.chainId) || !fields.chainId || fields.chainId < 1)
    throw new Error('The sign-in chain ID is invalid.')
  const issued = fields.issuedAt?.getTime()
  if (!issued || !Number.isFinite(issued) || issued > now + 30_000 || issued < now - 600_000)
    throw new Error('The sign-in message is stale or has an invalid issue time.')
  const expires = fields.expirationTime?.getTime()
  if (
    expires !== undefined &&
    (!Number.isFinite(expires) || expires <= now || expires <= issued || expires > issued + 600_000)
  )
    throw new Error('The sign-in expiry is invalid or expired.')
  const notBefore = fields.notBefore?.getTime()
  if (
    notBefore !== undefined &&
    (!Number.isFinite(notBefore) ||
      notBefore > now ||
      (expires !== undefined && notBefore >= expires))
  )
    throw new Error('The sign-in message is not valid yet.')
  if (fields.scheme && fields.scheme !== target.protocol.slice(0, -1))
    throw new Error('The sign-in scheme does not match this application.')
  return { ...fields, address: fields.address, chainId: fields.chainId }
}
