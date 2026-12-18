import { decodeAbiParameters, encodeAbiParameters, parseAbiParameters, type Hex } from 'viem'

const parameters = parseAbiParameters('uint16 version, bytes32 messageId, uint32 sourceEid, bytes32 sourceSender, bytes32 target, bytes payload')
const maximumPayloadBytes = 65536
const maximumEnvelopeBytes = 224 + maximumPayloadBytes

export interface FoundationEnvelopeInspection {
  scope: 'unauthenticated-wire-inspection'
  authenticated: false
  version: 1
  messageId: Hex
  sourceEid: number
  sourceSender: Hex
  target: Hex
  payload: Hex
}

/** Bounded canonical ABI inspection only. Neither endpoint identity nor relay
 * authority is established by these bytes. No nonce, expiry or deployment
 * metadata is invented, and this is not a receiver authentication adapter.
 * Full bytes32 targets preserve Solana identities without address truncation. */
export function inspectFoundationEnvelope(encoded: unknown): FoundationEnvelopeInspection {
  if (typeof encoded !== 'string' || encoded.length < 450 ||
      encoded.length > 2 + maximumEnvelopeBytes * 2 || !/^0x(?:[0-9a-fA-F]{2})+$/.test(encoded))
    throw Error('Invalid bounded Foundation envelope.')
  try {
    const values = decodeAbiParameters(parameters, encoded as Hex)
    const [version, messageId, sourceEid, sourceSender, target, payload] = values
    if (version !== 1 || sourceEid < 1 ||
        [messageId, sourceSender, target].some(value => /^0x0{64}$/i.test(value)) ||
        payload.length > 2 + maximumPayloadBytes * 2 ||
        encodeAbiParameters(parameters, values) !== encoded.toLowerCase())
      throw Error('Noncanonical or unsupported Foundation envelope.')
    return { scope: 'unauthenticated-wire-inspection', authenticated: false,
      version: 1, messageId, sourceEid, sourceSender, target, payload }
  } catch {
    throw Error('Invalid bounded Foundation envelope.')
  }
}
