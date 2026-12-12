import type { CalldataEncodable } from 'genlayer-js/types'
import { CalldataAddress } from 'genlayer-js/types'
import type { ContractParam } from '@/types'
import { literalJson, pythonLiteral } from './python-literal'

export function checkJson(value: unknown): CalldataEncodable {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  )
    return value
  if (value instanceof CalldataAddress) return new CalldataAddress(new Uint8Array(value.bytes))
  if (value instanceof Uint8Array) return new Uint8Array(value)
  if (value instanceof Map) {
    if (![...value.keys()].every((key) => typeof key === 'string'))
      throw new Error('Argument map keys must be strings.')
    return new Map([...value.entries()].map(([key, item]) => [key, checkJson(item)]))
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))
      throw new Error('JSON numbers must be finite and preserve integer precision.')
    return value
  }
  if (Array.isArray(value)) return value.map(checkJson)
  if (typeof value === 'object' && value)
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, checkJson(item)]))
  throw new Error('Unsupported argument value.')
}

export function defaultArgument(param: ContractParam): string {
  if (param.defaultValue === undefined) return ''
  try {
    const value = pythonLiteral(param.defaultValue)
    if (param.type === 'str') return typeof value === 'string' ? value : ''
    if (param.type === 'bool') return typeof value === 'boolean' ? String(value) : ''
    if (param.type === 'int') return typeof value === 'bigint' ? value.toString() : ''
    if (param.type === 'float')
      return typeof value === 'number' || typeof value === 'bigint' ? String(value) : ''
    return literalJson(value)
  } catch {
    return ''
  }
}

export function encodeArgument(value: unknown, param: ContractParam): CalldataEncodable {
  if (value === undefined) {
    if (param.defaultValue !== undefined) value = defaultArgument(param)
    else if (param.required) throw new Error(`${param.name} is required.`)
    else value = ''
  }
  const raw = typeof value === 'string' ? value : String(value)
  switch (param.type) {
    case 'int': {
      if (!/^-?\d+$/.test(raw.trim())) throw new Error(`${param.name} must be a whole number.`)
      if (typeof value === 'number' && !Number.isSafeInteger(value))
        throw new Error(`${param.name} exceeds safe numeric precision. Enter it as text.`)
      const integer = BigInt(raw)
      const size = param.rawType?.match(/^([ui])(\d+)$/i)
      if (size) {
        const bits = BigInt(size[2]),
          unsigned = size[1].toLowerCase() === 'u'
        const min = unsigned ? 0n : -(2n ** (bits - 1n)),
          max = unsigned ? 2n ** bits - 1n : 2n ** (bits - 1n) - 1n
        if (integer < min || integer > max)
          throw new Error(`${param.name} is outside the ${param.rawType} range.`)
      }
      return integer
    }
    case 'float': {
      if (!raw.trim() || !Number.isFinite(Number(raw)))
        throw new Error(`${param.name} must be a finite number.`)
      return Number(raw)
    }
    case 'bool': {
      if (typeof value === 'boolean') return value
      if (/^(true|1)$/i.test(raw)) return true
      if (/^(false|0)$/i.test(raw)) return false
      throw new Error(`${param.name} must be true or false.`)
    }
    case 'list':
    case 'dict': {
      const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value
      if (
        param.type === 'list'
          ? !Array.isArray(parsed)
          : !parsed || typeof parsed !== 'object' || Array.isArray(parsed)
      )
        throw new Error(
          `${param.name} must be a JSON ${param.type === 'list' ? 'array' : 'object'}.`
        )
      return checkJson(parsed)
    }
    default:
      if (typeof value !== 'string') return checkJson(value)
      return value
  }
}
export function coerceArgs(
  values: Record<string, unknown>,
  params: ContractParam[]
): Record<string, CalldataEncodable> {
  return Object.fromEntries(
    params.map((param) => [param.name, encodeArgument(values[param.name], param)])
  )
}
export function orderedArgs(
  values: Record<string, unknown>,
  params: ContractParam[]
): CalldataEncodable[] {
  return params.map((param) => encodeArgument(values[param.name], param))
}
