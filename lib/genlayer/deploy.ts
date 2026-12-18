import type { DeployOptions, DeployResult } from '@/types'
import { parseContract, validateContract } from './parser'
import { defaultArgument } from './arguments'
import { encodeSchemaInvocation } from './schema'
import { schemaFormValue } from './form-values'
import type { ContractParamsSchema } from 'genlayer-js/types'
import { createReadClient } from './client'
import { executeTransaction } from './transactions'
import type { TransactionRecord } from './transaction-store'
import { assertExecutionNetwork } from './networks'

export class TransactionExecutionError extends Error {
  constructor(readonly transaction: TransactionRecord) {
    super(transaction.error ?? `Transaction ${transaction.phase}.`)
    this.name = 'TransactionExecutionError'
  }
}
export async function deployContract(options: DeployOptions): Promise<DeployResult> {
  const { contractSource, constructorArgs, networkId, address, provider, onLog } = options
  assertExecutionNetwork(networkId)
  const validation = validateContract(contractSource)
  if (!validation.valid) throw new Error(validation.errors.join(' '))
  const parsed = parseContract(contractSource)
  const client = await createReadClient(networkId)
  onLog({ level: 'info', message: 'Checking contract schema against the selected runtime.' })
  const schema = await client.getContractSchemaForCode(contractSource)
  const value = (name: string, declared: ContractParamsSchema): unknown => {
    const parameter = parsed.constructorParams.find((item) => item.name === name)
    const raw = Object.hasOwn(constructorArgs, name)
      ? constructorArgs[name]
      : parameter?.defaultValue === undefined
        ? undefined
        : defaultArgument(parameter)
    return typeof raw === 'string' ? schemaFormValue(raw, declared) : raw
  }
  const { args, kwargs } = encodeSchemaInvocation(
    schema.ctor.params.map(([name, declared]) => value(name, declared)),
    Object.fromEntries(
      Object.entries(schema.ctor.kwparams).map(([name, declared]) => [name, value(name, declared)])
    ),
    schema.ctor
  )
  let previous = ''
  const transaction = await executeTransaction(
    {
      kind: 'deploy',
      networkId,
      account: address,
      code: contractSource,
      expectedEnvironmentId: options.expectedEnvironmentId,
      contractName: parsed.className,
      args,
      kwargs
    },
    {
      provider,
      feeProfile: options.feeProfile,
      signal: options.signal,
      reviewQuote:
        options.reviewQuote ??
        (async () => {
          throw new Error('A fee review is required before deployment.')
        }),
      onUpdate: (update) => {
        const message =
          update.error ??
          `${update.phase}${update.statusName ? ` (${update.statusName})` : ''}: ${update.hash}`
        if (message !== previous)
          onLog({
            level:
              update.phase === 'failed'
                ? 'error'
                : update.successful
                  ? 'success'
                  : update.error
                    ? 'warn'
                    : 'info',
            message
          })
        previous = message
      }
    }
  )
  if (transaction.phase === 'failed' || transaction.phase === 'cancelled')
    throw new TransactionExecutionError(transaction)
  if (transaction.successful && !transaction.contractAddress)
    throw new TransactionExecutionError({
      ...transaction,
      error:
        'Execution finalized, but the SDK did not return a contract address. Inspect the recorded transaction before retrying.'
    })
  return {
    contractAddress: transaction.successful ? transaction.contractAddress! : '',
    transactionHash: transaction.hash,
    network: networkId,
    deployedAt: transaction.createdAt,
    contractName: parsed.className,
    outcome: transaction.successful ? 'finalized' : 'pending',
    transactionId: transaction.id
  }
}
