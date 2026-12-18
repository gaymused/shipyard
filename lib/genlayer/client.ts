import { createClient } from 'genlayer-js'
import type { CalldataEncodable, TransactionHash } from 'genlayer-js/types'
import { getAddress, isAddress } from 'viem'
import { deploymentFingerprint, resolveSdkChain } from './chains'
import { verifyNetwork } from './capabilities'
import { asWalletProvider } from './provider'
import { encodeSchemaInvocation } from './schema'
import { readWithDeadline } from './deadline'
import { decodeContractCode } from './code-bytes'
import type { NetworkId } from '@/types'
import { assertExecutionNetwork, NETWORKS } from './networks'

type SdkClient = ReturnType<typeof createClient>
export type GenLayerClient = SdkClient & {
  getContractCodeBytes: (address: `0x${string}`) => Promise<Uint8Array>
}
function boundedReads(client: SdkClient): GenLayerClient {
  return {
    ...client,
    getContractCodeBytes: (address) =>
      readWithDeadline(async () => {
        const request = client.request as (args: {
          method: 'gen_getContractCode'
          params: unknown[]
        }) => Promise<unknown>
        return decodeContractCode(
          await request({
            method: 'gen_getContractCode',
            params: client.chain?.isStudio
              ? [checkedAddress(address)]
              : [{ address: checkedAddress(address) }]
          })
        )
      }),
    getContractCode: (address) =>
      readWithDeadline(() => client.getContractCode(checkedAddress(address))),
    getContractSchema: (address) =>
      readWithDeadline(() => client.getContractSchema(checkedAddress(address))),
    getContractSchemaForCode: (code) =>
      readWithDeadline(() => client.getContractSchemaForCode(code)),
    getTransaction: (args) => readWithDeadline(() => client.getTransaction(args)),
    estimateTransactionFees: (args) => readWithDeadline(() => client.estimateTransactionFees(args)),
    getCurrentFeePolicy: () => readWithDeadline(() => client.getCurrentFeePolicy())
  }
}
export function checkedAddress(value: string): `0x${string}` {
  if (!isAddress(value)) throw new Error('Enter a valid contract or wallet address.')
  return getAddress(value)
}
export function checkedHash(value: string): TransactionHash {
  if (!/^0x[0-9a-f]{64}$/i.test(value))
    throw new Error('Enter a valid 32-byte GenLayer transaction ID.')
  return value as TransactionHash
}
export async function createReadClient(
  networkId: NetworkId,
  account?: string
): Promise<GenLayerClient> {
  const network = NETWORKS[networkId]
  const verified = network.addressManager ? await verifyNetwork(networkId) : null
  const chain = await resolveSdkChain(networkId)
  if (verified && (verified.deploymentId !== network.deploymentId ||
      verified.deploymentFingerprint !== deploymentFingerprint(chain))) {
    throw new Error('The selected consensus deployment changed during the read check.')
  }
  return boundedReads(
    createClient({
      chain,
      ...(account ? { account: checkedAddress(account) } : {})
    })
  )
}
export async function createSignerClientWithProvider(
  networkId: NetworkId,
  address: string,
  provider: unknown
): Promise<GenLayerClient> {
  assertExecutionNetwork(networkId)
  return boundedReads(
    createClient({
      chain: await resolveSdkChain(networkId),
      account: checkedAddress(address),
      provider: asWalletProvider(provider)
    })
  )
}
export async function readContractMethod(
  networkId: NetworkId,
  contractAddress: string,
  methodName: string,
  args: CalldataEncodable[] = [],
  account?: string,
  kwargs: Record<string, CalldataEncodable> = {}
): Promise<unknown> {
  const client = await createReadClient(networkId, account)
  const contract = checkedAddress(contractAddress)
  const schema = await client.getContractSchema(contract)
  if (!Object.hasOwn(schema.methods, methodName) || !schema.methods[methodName].readonly)
    throw new Error('The selected method is not a public read method in the deployed schema.')
  const encoded = encodeSchemaInvocation(args, kwargs, schema.methods[methodName])
  return readWithDeadline(() =>
    client.readContract({ address: contract, functionName: methodName, ...encoded })
  )
}
export async function getOnChainCode(networkId: NetworkId, address: string): Promise<string> {
  return (await createReadClient(networkId)).getContractCode(checkedAddress(address))
}
export async function getDeployTx(
  networkId: NetworkId,
  hash: string
): Promise<{ from?: string; contractAddress?: string; isDeploy: boolean; code?: string }> {
  const tx = await (await createReadClient(networkId)).getTransaction({ hash: checkedHash(hash) })
  const decoded = tx.txDataDecoded
  const deployed = decoded && 'contractAddress' in decoded ? decoded : undefined
  return {
    from: tx.from_address ?? tx.sender,
    contractAddress: deployed?.contractAddress ?? tx.recipient ?? tx.to_address,
    isDeploy: Boolean(deployed || tx.data?.contract_code),
    code:
      deployed?.code ??
      (typeof tx.data?.contract_code === 'string' ? tx.data.contract_code : undefined)
  }
}
