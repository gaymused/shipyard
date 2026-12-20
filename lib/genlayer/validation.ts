import { keccak256, toHex } from 'viem'
import { createReadClient, type GenLayerClient } from './client'
import { validateContract } from './parser'
import { record } from './rpc'
import type { NetworkId } from '@/types'
import { inspectContractPackage } from './contract-package'

export type RuntimeSchema = Awaited<ReturnType<GenLayerClient['getContractSchemaForCode']>>
export function checkedRuntimeSchema(value: unknown): RuntimeSchema {
  const schema = record(value),
    ctor = record(schema.ctor),
    methods = record(schema.methods)
  if (
    !schema.ctor ||
    !schema.methods ||
    Array.isArray(schema.methods) ||
    !Array.isArray(ctor.params) ||
    !ctor.kwparams ||
    typeof ctor.kwparams !== 'object'
  )
    throw new Error('The runtime returned an unsupported contract schema.')
  if (
    Object.keys(methods).length > 200 ||
    new TextEncoder().encode(JSON.stringify(value)).byteLength > 65_536
  )
    throw new Error('The runtime schema exceeds the supported form size.')
  for (const method of [ctor, ...Object.values(methods).map(record)]) {
    if (
      !Array.isArray(method.params) ||
      method.params.length > 100 ||
      !method.kwparams ||
      typeof method.kwparams !== 'object' ||
      Array.isArray(method.kwparams)
    )
      throw new Error('The runtime returned an unsupported method schema.')
    for (const pair of method.params)
      if (
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        typeof pair[0] !== 'string' ||
        pair[0].length > 200
      )
        throw new Error('The runtime returned invalid argument names.')
  }
  if (Object.keys(methods).some((name) => name.length > 200))
    throw new Error('The runtime returned oversized method names.')
  return value as RuntimeSchema
}
export type RuntimeValidation = {
  status: 'rejected' | 'unavailable' | 'schema-checked'
  network: NetworkId
  checkedAt: string
  sourceHash: string
  errors: string[]
  warnings: string[]
  schema?: RuntimeSchema
}

async function checkRuntimeSchema(network: NetworkId, code: string | Uint8Array) {
  let client: GenLayerClient
  try {
    client = await createReadClient(network)
  } catch (cause) {
    return { status: 'unavailable', error: cause instanceof Error ? cause.message : 'The selected runtime could not be verified.' } as const
  }
  try {
    return { status: 'schema-checked', schema: checkedRuntimeSchema(await client.getContractSchemaForCode(code)) } as const
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : 'The runtime schema check did not complete.'
    const unavailable = /timeout|timed out|fetch failed|network|unavailable|HTTP (?:429|5\d\d)/i.test(error)
    return { status: unavailable ? 'unavailable' : 'rejected', error } as const
  }
}

export async function validateRuntimePackage(
  bytes: Uint8Array,
  network: NetworkId
): Promise<RuntimeValidation> {
  const base = { network, checkedAt: new Date().toISOString(), sourceHash: keccak256(toHex(bytes)) }
  let pkg: ReturnType<typeof inspectContractPackage>
  try {
    pkg = inspectContractPackage(bytes)
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'The package check did not complete.'
    return { ...base, status: 'rejected', errors: [message.slice(0, 2000)], warnings: [] }
  }
  const result = await checkRuntimeSchema(network, pkg.bytes)
  if (result.status !== 'schema-checked') return { ...base, status: result.status, errors: [result.error.slice(0, 2000)], warnings: [] }
  return { ...base, ...result, errors: [], warnings: [
    'Package schema acceptance does not prove execution behavior, security, or fee coverage.'
  ] }
}
export async function validateRuntimeSource(
  source: string,
  network: NetworkId
): Promise<RuntimeValidation> {
  const base = {
    network,
    checkedAt: new Date().toISOString(),
    sourceHash: keccak256(toHex(source))
  }
  if (new TextEncoder().encode(source).byteLength > 131_072)
    return {
      ...base,
      status: 'rejected',
      errors: ['Contract source exceeds the supported single-file size.'],
      warnings: []
    }
  const outline = validateContract(source)
  if (!outline.valid)
    return { ...base, status: 'rejected', errors: outline.errors, warnings: outline.warnings }
  const result = await checkRuntimeSchema(network, source)
  if (result.status !== 'schema-checked') return { ...base, status: result.status, errors: [result.error.slice(0, 2000)], warnings: outline.warnings }
  return { ...base, ...result, errors: [], warnings: [
    ...outline.warnings, 'Schema acceptance does not prove execution behavior, security, or fee coverage.'
  ] }
}
