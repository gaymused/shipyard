import type { ContractMethodBase, ContractParamsSchema } from 'genlayer-js/types'
import { encodeSchemaInvocation } from './schema'

export function schemaFormValue(value: string | undefined, schema: ContractParamsSchema): unknown {
  if (value === undefined) return undefined
  if (schema === 'null' || schema === 'any' || typeof schema === 'object') {
    try {
      return JSON.parse(value) as unknown
    } catch {
      throw new Error(
        'Enter a valid JSON value for the declared type. Quote strings and large integers in JSON to preserve precision.'
      )
    }
  }
  return value
}
export function encodeFormInvocation(
  values: Readonly<Record<string, string>>,
  method: ContractMethodBase
) {
  return encodeSchemaInvocation(
    method.params.map(([name, schema]) => schemaFormValue(values[name], schema)),
    Object.fromEntries(
      Object.entries(method.kwparams).map(([name, schema]) => [
        name,
        schemaFormValue(values[name], schema),
      ])
    ),
    method
  )
}
