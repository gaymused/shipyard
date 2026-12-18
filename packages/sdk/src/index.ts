export type BlockchainId = 'genlayer-testnet' | 'genlayer-mainnet'
export type SdkErrorCode = 'CONFIGURATION' | 'INPUT' | 'TRANSPORT' | 'HTTP' | 'RESPONSE' | 'UNAVAILABLE'
export class ShipyardError extends Error {
  constructor(readonly code: SdkErrorCode, message: string, readonly status?: number) {
    super(message)
    this.name = 'ShipyardError'
  }
}
export interface BlockchainInformation {
  id: BlockchainId
  name: string
  environment: 'testnet' | 'mainnet'
  chainId: number
  genesisHash: string
  explorerUrl: string
  nativeCurrency: { name: string; symbol: string; decimals: number }
  executionEnabled: false
  genesisProvenance: string
  information: string
  blockchainReads: string
  evidenceDate: string
  limitations: string
  settlementCheckpoint?: {
    height: string
    hash: string
    sendRoot: string
    verifiedAt: string
    confirmationUrl: string
  }
}
export interface DeploymentInformation {
  id: string
  name: string
  chainId: number
  blockchainId: string
  deploymentId: string
  status: string
  intelligentContractReads: string
  executionEnabled: false
}
export interface NetworkCatalog {
  sdkVersion: string
  catalog: { blockchains: BlockchainInformation[]; deployments: DeploymentInformation[] }
}
export interface BlockchainObservation {
  blockchainId: BlockchainId
  chainId: number
  blockNumber: string
  blockHash: string
  checkedAt: string
  expiresAt: string
  status: 'observed'
  genesisProvenance: string
  independentlyVerified: false
  executionEnabled: false
  address?: string
  balanceBaseUnits?: string
  nativeCurrency: BlockchainInformation['nativeCurrency']
}
type Obj = Record<string, unknown>
export type ExecutionCapability = 'managedClaims' | 'bridgeExecution' | 'crossChainExecution' | 'interoperabilityExecution' | 'guardianExecution'
export interface ProductCatalog {
  schemaVersion: 1
  executionEnabled: false
  faucets: Array<{ id: string; blockchainId: string; name: string; network: string; asset: string; mode: 'external'; enabled: boolean; url: string; source: string; verifiedAt: string; eligibility: string; claimAmount: string | null; cooldown: string | null }>
  routes: Array<{ id: string; providerId: string; sourceBlockchain: string; destinationBlockchain: string }>
  capabilities: { faucetDirectory: 'implemented' } & Record<ExecutionCapability, 'unavailable'>
}
const executionCapabilities = ['managedClaims', 'bridgeExecution', 'crossChainExecution', 'interoperabilityExecution', 'guardianExecution'] as const
export type ProductModule = 'faucet' | 'guardian' | 'bridge' | 'crossChain' | 'interoperability' | 'settlement'
export interface ModuleStatus {
  module: ProductModule
  availability: 'unavailable'
  executionEnabled: false
  provenance: 'validated-catalog-policy'
  reason: string
}
const moduleReasons: Record<ProductModule, string> = {
  faucet: 'External discovery only. Managed claims are not operationally qualified.',
  guardian: 'Local policy components exist. No execution route is qualified.',
  bridge: 'No qualified executable bridge routes are configured.',
  crossChain: 'No qualified live messaging transport is configured.',
  interoperability: 'No qualified executable provider routes are configured.',
  settlement: 'No live execution or settlement status service is exposed by this SDK.'
}
/** Unsupported operations fail locally before transport or wallet access. */
export function requireExecution(capability: ExecutionCapability): never {
  if (!executionCapabilities.includes(capability)) throw new ShipyardError('INPUT', 'Unknown execution capability.')
  throw new ShipyardError('UNAVAILABLE', 'This execution capability is unavailable in this SDK.')
}
const address = /^0x[0-9a-f]{40}$/i
const hash = /^0x[0-9a-f]{64}$/i
const quantity = /^(?:0|[1-9]\d{0,77})$/
const invalid = () => new ShipyardError('RESPONSE', 'The service returned an unsupported response.')
function obj(value: unknown): Obj {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid()
  return value as Obj
}
function text(value: unknown): string {
  if (typeof value !== 'string' || value.length > 4096) throw invalid()
  return value
}
function identity(id: unknown, chainId: unknown) {
  if (!((id === 'genlayer-testnet' && chainId === 4221) ||
    (id === 'genlayer-mainnet' && chainId === 42424242))) throw invalid()
}
function settlementCheckpoint(value: unknown): BlockchainInformation['settlementCheckpoint'] {
  if (value === null || value === undefined) return undefined
  const checkpoint = obj(value)
  const height = text(checkpoint.height), blockHash = text(checkpoint.hash), sendRoot = text(checkpoint.sendRoot)
  const verifiedAt = text(checkpoint.verifiedAt), confirmationUrl = new URL(text(checkpoint.confirmationUrl))
  if (!/^0x[1-9a-f][0-9a-f]{0,63}$/i.test(height) ||
    ![blockHash, sendRoot].every(value => hash.test(value) && !/^0x0{64}$/i.test(value)) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(verifiedAt) || new Date(verifiedAt).toISOString().slice(0, 10) !== verifiedAt ||
    confirmationUrl.protocol !== 'https:' || confirmationUrl.username || confirmationUrl.password ||
    confirmationUrl.search || confirmationUrl.hash) throw invalid()
  return { height, hash: blockHash, sendRoot, verifiedAt, confirmationUrl: confirmationUrl.href }
}
function currency(value: unknown): BlockchainInformation['nativeCurrency'] {
  const data = obj(value)
  if (data.decimals !== 18 || data.symbol !== 'GEN' || data.name !== 'GEN') throw invalid()
  return { name: 'GEN', symbol: 'GEN', decimals: 18 }
}
function disabled(value: Obj) {
  if (value.executionEnabled !== false) throw invalid()
}
function safeLink(value: unknown): string {
  try {
    const url = new URL(text(value))
    if (url.protocol !== 'https:' || url.username || url.password) throw invalid()
    return url.href
  } catch { throw invalid() }
}
function parseProducts(value: unknown): ProductCatalog {
  const data = obj(value), capabilities = obj(data.capabilities)
  disabled(data)
  if (data.schemaVersion !== 1 || !Array.isArray(data.faucets) || data.faucets.length > 100 ||
    !Array.isArray(data.routes) || data.routes.length !== 0 || capabilities.faucetDirectory !== 'implemented' ||
    executionCapabilities.some(key => capabilities[key] !== 'unavailable')) throw invalid()
  const seen = new Set<string>()
  const faucets = data.faucets.map(value => {
    const p = obj(value), id = text(p.id)
    if (seen.has(id) || p.mode !== 'external' || typeof p.enabled !== 'boolean' || !Number.isFinite(Date.parse(text(p.verifiedAt)))) throw invalid()
    seen.add(id)
    return { id, blockchainId: text(p.blockchainId), name: text(p.name), network: text(p.network), asset: text(p.asset),
      mode: 'external' as const, enabled: p.enabled, url: safeLink(p.url), source: safeLink(p.source),
      verifiedAt: text(p.verifiedAt), eligibility: text(p.eligibility),
      claimAmount: p.claimAmount === null ? null : text(p.claimAmount), cooldown: p.cooldown === null ? null : text(p.cooldown) }
  })
  return { schemaVersion: 1, executionEnabled: false, faucets, routes: [], capabilities: {
    faucetDirectory: 'implemented', managedClaims: 'unavailable', bridgeExecution: 'unavailable',
    crossChainExecution: 'unavailable', interoperabilityExecution: 'unavailable', guardianExecution: 'unavailable' } }
}
function parseCatalog(value: unknown): NetworkCatalog {
  const data = obj(value), catalog = obj(data.catalog)
  if (!Array.isArray(catalog.blockchains) || catalog.blockchains.length > 20 ||
    !Array.isArray(catalog.deployments) || catalog.deployments.length > 100) throw invalid()
  const seen = new Set<string>()
  const blockchains = catalog.blockchains.map((value): BlockchainInformation => {
    const chain = obj(value)
    identity(chain.id, chain.chainId); disabled(chain)
    if (!hash.test(text(chain.genesisHash)) || seen.has(text(chain.id)) ||
      chain.environment !== (chain.id === 'genlayer-mainnet' ? 'mainnet' : 'testnet')) throw invalid()
    seen.add(text(chain.id))
    const explorer = new URL(text(chain.explorerUrl))
    if (explorer.protocol !== 'https:' || explorer.username || explorer.password) throw invalid()
    const checkpoint = settlementCheckpoint(chain.settlementCheckpoint)
    return {
      id: chain.id as BlockchainId, name: text(chain.name), chainId: chain.chainId as number,
      environment: chain.id === 'genlayer-mainnet' ? 'mainnet' : 'testnet', genesisHash: text(chain.genesisHash), explorerUrl: explorer.href,
      nativeCurrency: currency(chain.nativeCurrency), executionEnabled: false,
      genesisProvenance: text(chain.genesisProvenance), information: text(chain.information),
      blockchainReads: text(chain.blockchainReads), evidenceDate: text(chain.evidenceDate), limitations: text(chain.limitations),
      ...(checkpoint ? { settlementCheckpoint: checkpoint } : {})
    }
  })
  const deploymentIds = new Set<string>()
  const deployments = catalog.deployments.map((value): DeploymentInformation => {
    const d = obj(value); disabled(d)
    if (!Number.isSafeInteger(d.chainId) || Number(d.chainId) < 1 || deploymentIds.has(text(d.id))) throw invalid()
    deploymentIds.add(text(d.id))
    return { id: text(d.id), name: text(d.name), chainId: d.chainId as number,
      blockchainId: text(d.blockchainId), deploymentId: text(d.deploymentId), status: text(d.status),
      intelligentContractReads: text(d.intelligentContractReads), executionEnabled: false }
  })
  return { sdkVersion: text(data.sdkVersion), catalog: { blockchains, deployments } }
}
function parseObservation(value: unknown, requested: BlockchainId, requestedAddress?: string): BlockchainObservation {
  const d = obj(value); identity(d.blockchainId, d.chainId); disabled(d)
  const checked = Date.parse(text(d.checkedAt)), expires = Date.parse(text(d.expiresAt)), now = Date.now()
  if (d.blockchainId !== requested || d.status !== 'observed' || d.independentlyVerified !== false ||
    !quantity.test(text(d.blockNumber)) || !hash.test(text(d.blockHash)) ||
    BigInt(text(d.blockNumber)) >= 2n ** 256n || /^0x0{64}$/i.test(text(d.blockHash)) ||
    !Number.isFinite(checked) || !Number.isFinite(expires) || checked > now + 5_000 ||
    expires <= now || expires <= checked || expires - checked > 30_000) throw invalid()
  if (requestedAddress) {
    if (!address.test(text(d.address)) || text(d.address).toLowerCase() !== requestedAddress.toLowerCase() ||
      !quantity.test(text(d.balanceBaseUnits)) || BigInt(text(d.balanceBaseUnits)) >= 2n ** 256n) throw invalid()
  } else if (d.address !== undefined || d.balanceBaseUnits !== undefined) throw invalid()
  return { blockchainId: requested, chainId: d.chainId as number, blockNumber: text(d.blockNumber),
    blockHash: text(d.blockHash), checkedAt: text(d.checkedAt), expiresAt: text(d.expiresAt), status: 'observed',
    genesisProvenance: text(d.genesisProvenance), independentlyVerified: false, executionEnabled: false,
    nativeCurrency: currency(d.nativeCurrency),
    ...(requestedAddress ? { address: text(d.address), balanceBaseUnits: text(d.balanceBaseUnits) } : {}) }
}

/** No signing, provider switching, private cookies or execution APIs are exposed. */
export function createShipyardClient(options: { baseUrl: string; fetch?: typeof fetch; timeoutMs?: number }) {
  let base: URL
  try { base = new URL(options.baseUrl) } catch { throw new ShipyardError('CONFIGURATION', 'Supply an explicit service base URL.') }
  if ((base.protocol !== 'https:' && !(base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname))) ||
    base.username || base.password || base.search || base.hash || base.pathname !== '/')
    throw new ShipyardError('CONFIGURATION', 'Use an HTTPS service origin or HTTP loopback origin without credentials.')
  const timeout = options.timeoutMs ?? 15_000
  if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 30_000)
    throw new ShipyardError('CONFIGURATION', 'Timeout must be between 1 and 30000 milliseconds.')
  const send = options.fetch ?? globalThis.fetch
  async function get(path: string): Promise<unknown> {
    try {
      const response = await send(new URL(path, base), { method: 'GET', credentials: 'omit', redirect: 'error',
        headers: { accept: 'application/json' }, signal: AbortSignal.timeout(timeout) })
      if (!response.ok) throw new ShipyardError('HTTP', 'The service could not complete the read.', response.status)
      const reader = response.body?.getReader()
      if (!reader) throw invalid()
      const decoder = new TextDecoder('utf-8', { fatal: true })
      let content = '', size = 0
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          size += value.byteLength
          if (size > 262_144) throw invalid()
          content += decoder.decode(value, { stream: true })
        }
        content += decoder.decode()
      } finally { await reader.cancel().catch(() => {}); reader.releaseLock() }
      try { return JSON.parse(content) } catch { throw invalid() }
    } catch (error) {
      if (error instanceof ShipyardError) throw error
      throw new ShipyardError('TRANSPORT', 'The service read failed.')
    }
  }
  async function products(): Promise<ProductCatalog> {
    try { return parseProducts(await get('/api/products')) }
    catch (error) { if (error instanceof ShipyardError) throw error; throw invalid() }
  }
  async function moduleStatus(module: ProductModule): Promise<ModuleStatus> {
    // Validate the current service projection. A response can never grant execution.
    await products()
    return { module, availability: 'unavailable', executionEnabled: false,
      provenance: 'validated-catalog-policy', reason: moduleReasons[module] }
  }
  return {
    products,
    faucet: {
      directory: async (): Promise<ProductCatalog['faucets']> => (await products()).faucets,
      status: () => moduleStatus('faucet')
    },
    guardian: { status: () => moduleStatus('guardian') },
    bridge: { status: () => moduleStatus('bridge') },
    crossChain: { status: () => moduleStatus('crossChain') },
    interoperability: { status: () => moduleStatus('interoperability') },
    settlement: { status: () => moduleStatus('settlement') },
    async networks(): Promise<NetworkCatalog> {
      try { return parseCatalog(await get('/api/networks')) }
      catch (error) { if (error instanceof ShipyardError) throw error; throw invalid() }
    },
    async readBlockchain(blockchain: BlockchainId, account?: string): Promise<BlockchainObservation> {
      if (!['genlayer-testnet', 'genlayer-mainnet'].includes(blockchain) ||
        (account !== undefined && !address.test(account))) throw new ShipyardError('INPUT', 'Select a supported blockchain and valid address.')
      const query = new URLSearchParams({ blockchain })
      if (account) query.set('address', account)
      try { return parseObservation(await get(`/api/networks/read?${query}`), blockchain, account) }
      catch (error) { if (error instanceof ShipyardError) throw error; throw invalid() }
    }
  }
}
