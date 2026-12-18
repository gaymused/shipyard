import { inspectContractPackage } from './contract-package'
import { createReadClient } from './client'
import { checkedRuntimeSchema } from './validation'
import { encodeFormInvocation } from './form-values'
import { parseContract } from './parser'
import { executeTransaction, type TransactionOptions } from './transactions'
import type { NetworkId } from '@/types'
import { assertExecutionNetwork } from './networks'

export async function deployContractPackage(
  bytes: Uint8Array,
  values: Record<string, string>,
  networkId: NetworkId,
  account: string,
  options: TransactionOptions
) {
  assertExecutionNetwork(networkId)
  const pkg = inspectContractPackage(bytes)
  const schema = checkedRuntimeSchema(
    await (await createReadClient(networkId)).getContractSchemaForCode(pkg.bytes)
  )
  const invocation = encodeFormInvocation(values, schema.ctor)
  return executeTransaction(
    {
      kind: 'deploy',
      networkId,
      account,
      code: pkg.bytes,
      contractName: parseContract(pkg.entrySource).className || 'Contract package',
      ...invocation
    },
    options
  )
}
