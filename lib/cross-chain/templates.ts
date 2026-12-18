/** Local demonstration payloads. Not a Foundation wire format or execution ABI. */
export type DemonstrationPayload =
  | { kind: 'hello'; text: string }
  | { kind: 'verification'; documentHash: string; verdict: 'accepted' | 'rejected' | 'unknown' }
  | { kind: 'oracle'; questionId: string; answer: string }
  | { kind: 'request'; requestId: string; question: string }
  | { kind: 'callback'; requestId: string; answer: string }
  | { kind: 'monitor'; messageId: string; observation: 'pending' | 'admitted' | 'unknown' }

const schemas: Record<DemonstrationPayload['kind'], readonly string[]> = {
  hello: ['kind', 'text'], verification: ['kind', 'documentHash', 'verdict'],
  oracle: ['kind', 'questionId', 'answer'], request: ['kind', 'requestId', 'question'],
  callback: ['kind', 'requestId', 'answer'], monitor: ['kind', 'messageId', 'observation']
}
const fail = (): never => { throw new Error('Invalid bounded demonstration payload.') }

export function validateDemonstrationPayload(value: unknown): DemonstrationPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail()
  const input = value as Record<string, unknown>
  const kind = input.kind
  if (typeof kind !== 'string' || !Object.hasOwn(schemas, kind)) return fail()
  const keys = schemas[kind as DemonstrationPayload['kind']]
  if (Object.keys(input).length !== keys.length || keys.some(key => !Object.hasOwn(input, key))) return fail()
  const output: Record<string, string> = {}
  for (const key of keys) {
    const field = input[key]
    if (typeof field !== 'string' || field.length < 1 || field.length > 256 || /[\u0000-\u001f\u007f]/.test(field)) return fail()
    if (key.endsWith('Id') && !/^[a-zA-Z0-9:._-]{1,64}$/.test(field)) return fail()
    if (key === 'documentHash' && !/^0x[0-9a-f]{64}$/i.test(field)) return fail()
    if (key === 'verdict' && !['accepted', 'rejected', 'unknown'].includes(field)) return fail()
    if (key === 'observation' && !['pending', 'admitted', 'unknown'].includes(field)) return fail()
    output[key] = field
  }
  return output as DemonstrationPayload
}

/** Canonical schema order and strict projection; no arbitrary call, address or value fields. */
export function encodeDemonstrationPayload(value: DemonstrationPayload): Uint8Array {
  const encoded = new TextEncoder().encode(JSON.stringify(validateDemonstrationPayload(value)))
  if (encoded.byteLength > 2048) return fail()
  return encoded
}

export function decodeDemonstrationPayload(bytes: Uint8Array): DemonstrationPayload {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength > 2048) return fail()
  try { return validateDemonstrationPayload(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))) }
  catch { return fail() }
}
