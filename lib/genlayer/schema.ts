import { CalldataAddress } from 'genlayer-js/types'
import type { CalldataEncodable, ContractParamsSchema, ContractMethodBase } from 'genlayer-js/types'
import { hexToBytes, isAddress, isHex } from 'viem'
import { checkJson, encodeArgument } from './arguments'

function jsonValue(value: unknown): unknown {
  return typeof value === 'string' ? (JSON.parse(value) as unknown) : value
}
export function encodeSchemaValue(
  value: unknown,
  schema: ContractParamsSchema,
  name: string
): CalldataEncodable {
  if (schema === 'int') return encodeArgument(value, { name, type: 'int', required: true })
  if (schema === 'bool') return encodeArgument(value, { name, type: 'bool', required: true })
  if (schema === 'string') {
    if (typeof value !== 'string') throw new Error(`${name} must be text.`)
    return value
  }
  if (schema === 'address') {
    if (value instanceof CalldataAddress) return value
    if (typeof value !== 'string' || !isAddress(value))
      throw new Error(`${name} must be an address.`)
    return new CalldataAddress(hexToBytes(value))
  }
  if (schema === 'bytes') {
    if (value instanceof Uint8Array) return value
    if (typeof value !== 'string' || !isHex(value) || value.length % 2 !== 0)
      throw new Error(`${name} must be hex-encoded bytes.`)
    return hexToBytes(value)
  }
  if (schema === 'null') {
    if (value !== null) throw new Error(`${name} must be null.`)
    return null
  }
  if (schema === 'any') return checkJson(value)
  if (schema === 'array') {
    const parsed = jsonValue(value)
    if (!Array.isArray(parsed)) throw new Error(`${name} must be an array.`)
    return parsed.map(checkJson)
  }
  if (schema === 'dict') {
    const parsed = jsonValue(value)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      throw new Error(`${name} must be an object.`)
    return checkJson(parsed)
  }
  if (Array.isArray(schema)) {
    const parsed = jsonValue(value)
    if (!Array.isArray(parsed)) throw new Error(`${name} must be an array.`)
    if (
      schema.length === 1 &&
      typeof schema[0] === 'object' &&
      schema[0] !== null &&
      '$rep' in schema[0]
    ) {
      const repeated = schema[0].$rep
      return parsed.map((item, index) => encodeSchemaValue(item, repeated, `${name}[${index}]`))
    }
    if (parsed.length !== schema.length)
      throw new Error(`${name} must contain ${schema.length} entries.`)
    return parsed.map((item, index) =>
      encodeSchemaValue(item, schema[index] as ContractParamsSchema, `${name}[${index}]`)
    )
  }
  if (typeof schema === 'object' && schema) {
    if ('$or' in schema && Array.isArray(schema.$or)) {
      for (const variant of schema.$or) {
        try {
          return encodeSchemaValue(value, variant as ContractParamsSchema, name)
        } catch {
          /* Try the next declared variant. */
        }
      }
      throw new Error(`${name} does not match any supported type in the contract schema.`)
    }
    const parsed = jsonValue(value)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      throw new Error(`${name} must be an object.`)
    if ('$dict' in schema)
      return Object.fromEntries(
        Object.entries(parsed).map(([key, item]) => [
          key,
          encodeSchemaValue(item, schema.$dict as ContractParamsSchema, `${name}.${key}`),
        ])
      )
    const values = parsed as Record<string, unknown>
    if (Object.keys(values).some((key) => !Object.hasOwn(schema, key)))
      throw new Error(`${name} has an undeclared field.`)
    return Object.fromEntries(
      Object.entries(schema).map(([key, field]) => [
        key,
        encodeSchemaValue(values[key], field as ContractParamsSchema, `${name}.${key}`),
      ])
    )
  }
  throw new Error(`${name} uses an unsupported contract schema type.`)
}
export function encodeSchemaArgs(
  values: readonly unknown[],
  method: ContractMethodBase
): CalldataEncodable[] {
  if (values.length !== method.params.length)
    throw new Error(
      `This method requires ${method.params.length} positional arguments; received ${values.length}.`
    )
  if (Object.keys(method.kwparams).length)
    throw new Error(
      'This method requires keyword arguments. Use a compatible SDK client until keyword forms are available.'
    )
  return method.params.map(([name, schema], index) =>
    encodeSchemaValue(values[index], schema, name)
  )
}

export function encodeSchemaInvocation(
  values: readonly unknown[],
  keywords: Readonly<Record<string, unknown>>,
  method: ContractMethodBase
): { args: CalldataEncodable[]; kwargs: Record<string, CalldataEncodable> } {
  if (values.length !== method.params.length)
    throw new Error(
      `This method requires ${method.params.length} positional arguments; received ${values.length}.`
    )
  for (const key of Object.keys(keywords))
    if (!Object.hasOwn(method.kwparams, key))
      throw new Error(`${key} is not a declared keyword argument.`)
  return {
    args: method.params.map(([name, schema], index) =>
      encodeSchemaValue(values[index], schema, name)
    ),
    kwargs: Object.fromEntries(
      Object.entries(method.kwparams).map(([name, schema]) => [
        name,
        encodeSchemaValue(keywords[name], schema, name),
      ])
    ),
  }
}
