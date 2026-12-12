import 'server-only'
import { consensusOutcome, hasAcceptedExecution } from '@/lib/genlayer/execution'
import { executionResultNumberToName } from 'genlayer-js/types'
import { fromRlp, hexToBytes, isAddress, toHex } from 'viem'
import { createReadClient, checkedAddress, checkedHash } from '@/lib/genlayer/client'
import { verifyNetwork } from '@/lib/genlayer/capabilities'
import { NETWORKS } from '@/lib/genlayer/networks'
import { record, rpcRequest } from '@/lib/genlayer/rpc'
import type { NetworkId } from '@/types'
import { environmentIdentity } from '@/lib/genlayer/environment'
import { checkedRuntimeSchema } from '@/lib/genlayer/validation'

export async function exactSourceHash(source: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source))
  return (
    '0x' + Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
  )
}
export type DeploymentEvidence = {
  environment_id: string
  address: string
  tx_id: string
  sender: string
  kind: 'deploy'
  phase: 'finalized'
  successful: true
  execution_result: string
  consensus_outcome?: 'accepted'
  source?: string
  schema?: unknown
  runner?: string
  chain_created_at: string | null
  settlement_hash?: string
}
export type EnvironmentEvidence = {
  identity: string
  network: NetworkId
  chain_id: number
  genesis_hash: string
  consensus_fingerprint: string
  reset_identity: null
  resets_expected: boolean
}
export type EvidenceResult =
  | { status: 'pending' | 'rejected'; reason: string }
  | { status: 'confirmed'; environment: EnvironmentEvidence; evidence: DeploymentEvidence }
type Dependencies = {
  reader: typeof createReadClient
  verify: typeof verifyNetwork
  rpc: typeof rpcRequest
}

function chainTime(value: unknown): string | null {
  let stamp =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^\d+$/.test(value)
        ? Number(value)
        : NaN
  if (Number.isFinite(stamp)) stamp = stamp < 1e12 ? stamp * 1000 : stamp
  else if (typeof value === 'string') stamp = Date.parse(value)
  return Number.isFinite(stamp) && stamp > 0 && stamp <= Date.now() + 300_000
    ? new Date(stamp).toISOString()
    : null
}
function pythonText(bytes: Uint8Array): string | undefined {
  if (bytes.length > 131_072) return undefined
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    if (
      [...text].some(
        (character) => character.charCodeAt(0) < 32 && !['\n', '\r', '\t'].includes(character)
      ) ||
      text.startsWith('PK\u0003\u0004')
    )
      return undefined
    return toHex(text).toLowerCase() === toHex(bytes).toLowerCase() ? text : undefined
  } catch {
    return undefined
  }
}
export async function inspectDeployment(
  networkId: NetworkId,
  address: string,
  hash: string,
  overrides: Partial<Dependencies> = {}
): Promise<EvidenceResult> {
  const target = checkedAddress(address).toLowerCase(),
    txId = checkedHash(hash).toLowerCase()
  const deps: Dependencies = {
    reader: createReadClient,
    verify: verifyNetwork,
    rpc: rpcRequest,
    ...overrides
  }
  try {
    const capability = await deps.verify(networkId)
    const reader = await deps.reader(networkId)
    const tx = await reader.getTransaction({ hash: checkedHash(txId) })
    const status = tx.statusName ?? tx.status
    if (status === 'CANCELED')
      return { status: 'rejected', reason: 'The deployment transaction was cancelled.' }
    if (status !== 'FINALIZED')
      return { status: 'pending', reason: 'Successful final execution has not been observed yet.' }
    const execution =
      tx.txExecutionResultName ??
      (tx.txExecutionResult !== undefined
        ? executionResultNumberToName[
            String(tx.txExecutionResult) as keyof typeof executionResultNumberToName
          ]
        : undefined)
    if (!execution)
      return {
        status: 'pending',
        reason: 'The finalized transaction has no supported execution result yet.'
      }
    if (!consensusOutcome(tx))
      return {
        status: 'pending',
        reason: 'The finalized receipt does not establish a supported consensus outcome.'
      }
    if (!hasAcceptedExecution(tx))
      return {
        status: 'rejected',
        reason: 'The transaction finalized without successful execution.'
      }
    const decoded = tx.txDataDecoded
    const deployment = decoded && 'contractAddress' in decoded ? decoded : undefined
    const raw = record(tx)
    const data = record(raw.data)
    // Studio's v0.6 JSON receipt has a different, observed wire representation.
    // It is accepted only on the two hosted Studio environments, with an exact
    // deployment type, matching requested hash, and matching created addresses.
    const studio =
      (networkId === 'studionet' || networkId === 'studio-dev') &&
      raw.typeHex === 1 &&
      typeof raw.hash === 'string' &&
      raw.hash.toLowerCase() === txId &&
      typeof data.contract_code === 'string' &&
      typeof data.contract_address === 'string' &&
      isAddress(data.contract_address)
    if (!deployment && !studio)
      return typeof data.contract_code === 'string'
        ? {
            status: 'pending',
            reason: 'The deployment payload has no qualified decoder for this environment.'
          }
        : { status: 'rejected', reason: 'The transaction is not a contract deployment.' }
    const created = deployment?.contractAddress ?? (studio ? data.contract_address : undefined)
    if (typeof created !== 'string' || !isAddress(created))
      return { status: 'pending', reason: 'A valid created-contract address is not available yet.' }
    if (created.toLowerCase() !== target)
      return {
        status: 'rejected',
        reason: 'The transaction deployed a different contract address.'
      }
    if (
      studio &&
      (typeof tx.recipient !== 'string' ||
        tx.recipient.toLowerCase() !== target ||
        typeof tx.to_address !== 'string' ||
        tx.to_address.toLowerCase() !== target)
    )
      return {
        status: 'rejected',
        reason: 'The deployment receipt contains conflicting created addresses.'
      }
    const sender = tx.sender ?? tx.from_address
    if (!sender || !isAddress(sender))
      return { status: 'pending', reason: 'The deployment sender cannot be verified yet.' }
    const genesis = record(
      await deps.rpc(NETWORKS[networkId].rpcUrl, 'eth_getBlockByNumber', ['0x0', false])
    )
    if (typeof genesis.hash !== 'string' || !/^0x[0-9a-f]{64}$/i.test(genesis.hash))
      return { status: 'pending', reason: 'The environment genesis identity is unavailable.' }
    const identity = environmentIdentity(networkId, capability.deploymentFingerprint, genesis.hash)
    let source: string | undefined
    const code = deployment?.code
    if (studio) {
      const encoded = String(data.contract_code)
      if (encoded.length > 174_764)
        return {
          status: 'rejected',
          reason: 'The deployment code exceeds the supported evidence size.'
        }
      if (encoded.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) {
        try {
          const binary = atob(encoded)
          if (btoa(binary) === encoded)
            source = pythonText(Uint8Array.from(binary, (character) => character.charCodeAt(0)))
        } catch {
          /* Unknown source encoding remains unavailable. */
        }
      }
    } else if (code && /^0x(?:[0-9a-f]{2})*$/i.test(code)) {
      if (code.length > 262_146)
        return {
          status: 'rejected',
          reason: 'The deployment code exceeds the supported evidence size.'
        }
      source = pythonText(hexToBytes(code))
    } else {
      try {
        // SDK 2.2.0 declares code as Hex but currently decodes it to text.
        // Recover original bytes from its canonical RLP payload to avoid lossy
        // UTF-8/BOM conversion in that convenience field.
        const calldata = raw.txCalldata ?? raw.txData
        if (
          typeof calldata === 'string' &&
          /^0x[0-9a-f]*$/i.test(calldata) &&
          calldata.length <= 524_290
        ) {
          const tuple = fromRlp(calldata as `0x${string}`)
          if (
            Array.isArray(tuple) &&
            tuple.length === 3 &&
            typeof tuple[0] === 'string' &&
            /^0x(?:[0-9a-f]{2})*$/i.test(tuple[0]) &&
            tuple[0].length <= 262_146
          )
            source = pythonText(hexToBytes(tuple[0] as `0x${string}`))
        }
      } catch {
        /* Binary/multi-file payloads require a separately qualified decoder. */
      }
    }
    let schema: unknown
    try {
      if (!source) throw new Error('The recorded source is unavailable.')
      const found = checkedRuntimeSchema(await reader.getContractSchemaForCode(source))
      if (new TextEncoder().encode(JSON.stringify(found)).byteLength <= 65_536) schema = found
    } catch {
      /* Deployment evidence remains distinct from current schema compatibility. */
    }
    return {
      status: 'confirmed',
      environment: {
        identity,
        network: networkId,
        chain_id: capability.chainId,
        genesis_hash: genesis.hash.toLowerCase(),
        consensus_fingerprint: capability.deploymentFingerprint,
        reset_identity: null,
        resets_expected: !!NETWORKS[networkId].resetsExpected
      },
      evidence: {
        environment_id: identity,
        address: target,
        tx_id: txId,
        sender: sender.toLowerCase(),
        kind: 'deploy',
        phase: 'finalized',
        successful: true,
        execution_result: execution,
        consensus_outcome: 'accepted',
        source,
        schema,
        runner: source?.match(/py-genlayer:([^"\s}]+)/)?.[1],
        chain_created_at: chainTime(raw.created_timestamp ?? raw.createdTimestamp ?? raw.created_at)
      }
    }
  } catch {
    return {
      status: 'pending',
      reason: 'The required deployment evidence could not be read. It will need reconciliation.'
    }
  }
}
