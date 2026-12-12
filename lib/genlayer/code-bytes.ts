export const MAX_DEPLOYED_CODE_BYTES = 1_048_576

/** gen_getContractCode returns base64. Preserve ZIP and UTF-8 octets exactly. */
export function decodeContractCode(value: unknown): Uint8Array {
  if (
    typeof value !== 'string' ||
    value.length > 1_398_104 ||
    value.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(value)
  )
    throw new Error('The RPC returned an unsupported code encoding or size.')
  const binary = atob(value)
  if (binary.length > MAX_DEPLOYED_CODE_BYTES || btoa(binary) !== value)
    throw new Error('The deployed code is oversized or not canonical base64.')
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}
