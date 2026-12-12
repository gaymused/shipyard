import { isAddress, parseEther } from 'viem'
import { isNetworkId, NETWORKS } from '@/lib/genlayer/networks'
import { isLoopbackCallback, type HandoffAction } from './protocol'
import { RequestError } from '@/lib/server/http'

export type RegisteredParameters = { action: HandoffAction; network: string } & Record<
  string,
  string
>
export const isCapability = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)
/** This preserves the reviewed form's wire fields without putting them in a URL. */
export function registrationParameters(body: Record<string, unknown>): RegisteredParameters {
  if (
    body.v !== 2 ||
    !body.parameters ||
    typeof body.parameters !== 'object' ||
    Array.isArray(body.parameters)
  )
    throw new RequestError(400, 'Provide a version 2 registered handoff request.')
  if (Object.keys(body).some((key) => !['v', 'parameters'].includes(key)))
    throw new RequestError(400, 'Unsupported request fields.')
  const input = body.parameters as Record<string, unknown>
  const allowed = [
    'action',
    'network',
    'environmentId',
    'address',
    'method',
    'args',
    'source',
    'value',
    'deployTx',
    'callback'
  ]
  if (
    Object.keys(input).some((key) => !allowed.includes(key)) ||
    Object.values(input).some(
      (value) =>
        typeof value !== 'string' ||
        value.length > 180000 ||
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value as string)
    )
  )
    throw new RequestError(400, 'The handoff parameters contain unsupported or oversized fields.')
  const value = input as Record<string, string>
  if (!['deploy', 'write', 'verify'].includes(value.action) || !isNetworkId(value.network))
    throw new RequestError(400, 'Choose a supported action and environment.')
  if (value.action !== 'verify' && !NETWORKS[value.network].writeEnabled)
    throw new RequestError(
      400,
      NETWORKS[value.network].unavailableReason || 'This environment is unavailable for writes.'
    )
  if (
    value.environmentId &&
    !new RegExp(`^${value.network}:0x[0-9a-f]{64}$`).test(value.environmentId)
  )
    throw new RequestError(400, 'Provide the exact recorded environment identity for this network.')
  if (value.network === 'localnet' && !value.environmentId)
    throw new RequestError(
      400,
      'Localnet registration requires the environment identity observed by the caller’s local node.'
    )
  if (value.action !== 'deploy' && !isAddress(value.address ?? ''))
    throw new RequestError(400, 'Provide a contract address.')
  if (value.action === 'write' && !/^[A-Za-z_]\w{0,99}$/.test(value.method ?? ''))
    throw new RequestError(400, 'Provide a public method name.')
  if (value.action !== 'write' && !value.source)
    throw new RequestError(400, 'Provide the bounded encoded source.')
  if (value.value !== undefined) {
    try {
      if (!/^\d+(\.\d{1,18})?$/.test(value.value) || parseEther(value.value) >= 2n ** 256n)
        throw new Error()
    } catch {
      throw new RequestError(
        400,
        'Provide a non-negative GEN amount with at most eighteen decimal places.'
      )
    }
  }
  if (value.deployTx && !/^0x[0-9a-f]{64}$/i.test(value.deployTx))
    throw new RequestError(400, 'Provide a valid deployment transaction ID.')
  if (value.callback && (!isLoopbackCallback(value.callback) || value.callback.length > 2048))
    throw new RequestError(400, 'Only bounded HTTP loopback callbacks are supported.')
  if (value.args && value.args.length > 65536)
    throw new RequestError(400, 'Arguments exceed the supported limit.')
  return { ...value, action: value.action as HandoffAction, network: value.network }
}
