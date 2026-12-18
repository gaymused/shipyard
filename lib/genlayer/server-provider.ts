import 'server-only'
import { rpcRequest } from './rpc'
import { TEST_DEPLOYMENT_NODE_URLS } from './networks'

export type PublicTestDeployment = 'testnet-clarke' | 'testnet-bradbury'
const definitions = {
  'testnet-clarke': { prefix: 'CLARKE', canonical: TEST_DEPLOYMENT_NODE_URLS['testnet-clarke'] },
  'testnet-bradbury': { prefix: 'BRADBURY', canonical: TEST_DEPLOYMENT_NODE_URLS['testnet-bradbury'] }
} as const
const readMethods = new Set([
  'eth_chainId', 'eth_blockNumber', 'eth_getBlockByNumber', 'eth_getCode',
  'eth_getStorageAt', 'eth_call', 'eth_getBalance', 'eth_getTransactionReceipt',
  'gen_syncing', 'gen_getContractSchema', 'gen_getContractCode',
  'gen_getTransactionReceipt', 'gen_getTransactionLifecycle'
])

/** No arbitrary endpoint from a request. Operator-approved hosts are server-only.
 * This is a connection, not deployment qualification or execution authorization. */
function connection(deployment: PublicTestDeployment) {
  if (!Object.hasOwn(definitions, deployment)) throw new Error('Unsupported node connection.')
  const definition = definitions[deployment]
  const configured = process.env[`SHIPYARD_${definition.prefix}_NODE_URL`]?.trim()
  const raw = configured || definition.canonical
  let url: URL
  try { url = new URL(raw) } catch { throw new Error('Node connection is unavailable.') }
  const allowed = (process.env.SHIPYARD_NODE_ALLOWED_HOSTS ?? '')
    .split(',').map(value => value.trim().toLowerCase()).filter(Boolean)
  const official = new URL(definition.canonical).hostname
  if (url.protocol !== 'https:' || url.username || url.password || url.hash ||
      (url.port && url.port !== '443') || (url.hostname !== official && !allowed.includes(url.hostname)))
    throw new Error('Node connection is unavailable.')
  // Explicit host approval cannot authorize loopback/private IP literals.
  if (/^(localhost|.*\.localhost|.*\.local|[0-9.]+|\[.*\])$/i.test(url.hostname))
    throw new Error('Node connection is unavailable.')
  // Custom DNS names need enforced egress outside application validation. A host
  // allowlist alone cannot prevent DNS rebinding into a private network.
  if (url.hostname !== official && process.env.SHIPYARD_NODE_EGRESS_QUALIFIED !== 'true')
    throw new Error('Node connection is unavailable.')
  const token = process.env[`SHIPYARD_${definition.prefix}_NODE_TOKEN`]?.trim()
  if (token && (token.length > 4096 || /[\r\n]/.test(token))) throw new Error('Node connection is unavailable.')
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {}
  return { url: url.href, headers }
}

export async function readConfiguredNode(
  deployment: PublicTestDeployment,
  method: string,
  params: unknown[] = [],
  signal?: AbortSignal
): Promise<unknown> {
  if (!readMethods.has(method)) throw new Error('This connection permits read methods only.')
  const endpoint = connection(deployment)
  // Endpoint and auth are never returned in public output or thrown diagnostics.
  return rpcRequest(endpoint.url, method, params, signal, endpoint.headers)
}
