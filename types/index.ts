// ─── Network ────────────────────────────────────────────────────────────────

export type NetworkId =
  | 'testnet-bradbury'
  | 'testnet-asimov'
  | 'testnet-clarke'
  | 'studionet'
  | 'studio-dev'
  | 'localnet'

export interface Network {
  id: NetworkId
  name: string
  rpcUrl: string
  chainRpcUrl: string
  sdkPreset:
    | 'testnetBradbury'
    | 'testnetAsimov'
    | 'testnetClarke'
    | 'studionet'
    | 'studioDevnet'
    | 'localnet'
  status: 'active' | 'preview' | 'unavailable' | 'retired' | 'local'
  writeEnabled: boolean
  /** Allows the main application to attempt a runtime-verified contract read. */
  appContractReadsEnabled?: boolean
  unavailableReason?: string
  deploymentId: string
  addressManager?: `0x${string}`
  genesisHash?: `0x${string}`
  faucetUrl?: string
  resetsExpected: boolean
  chainId: number
  isLive: boolean
  description: string
  explorerUrl?: string
  // When true, deploys to this network require an explicit confirmation step
  // (real-funds networks, e.g. a future Clarke testnet or mainnet). Defaults to
  // undefined/false for all current testnets: no behavior change until set.
  isMainnet?: boolean
}

// ─── Contract Parsing ────────────────────────────────────────────────────────

export type ParamType = 'str' | 'int' | 'float' | 'bool' | 'list' | 'dict' | 'unknown'

export interface ContractParam {
  name: string
  type: ParamType
  rawType?: string
  required: boolean
  defaultValue?: string
}

export interface ContractMethod {
  name: string
  type: 'read' | 'write'
  payable?: boolean
  params: ContractParam[]
  returnType: string
  docstring?: string
}

export interface ParsedContract {
  className: string
  constructorParams: ContractParam[]
  methods: ContractMethod[]
  stateVariables: Array<{ name: string; type: string }>
  raw: string
}

// ─── Deploy ──────────────────────────────────────────────────────────────────

export type DeployStatus = 'idle' | 'validating' | 'deploying' | 'pending' | 'success' | 'error'

export interface DeployLog {
  id: string
  timestamp: number
  level: 'info' | 'success' | 'error' | 'warn'
  message: string
}

export interface DeployResult {
  contractAddress: string
  transactionHash: string
  network: NetworkId
  deployedAt: number
  contractName: string
  outcome: 'finalized' | 'pending'
  transactionId: string
}

export interface DeployState {
  status: DeployStatus
  logs: DeployLog[]
  result: DeployResult | null
  error: string | null
}

// ─── Deploy Options ───────────────────────────────────────────────────────────

export interface DeployOptions {
  expectedEnvironmentId?: string
  contractSource: string
  constructorArgs: Record<string, unknown>
  networkId: NetworkId
  address: string
  provider: import('@/lib/genlayer/provider').WalletProvider
  onLog: (log: Omit<DeployLog, 'id' | 'timestamp'>) => void
  reviewQuote?: import('@/lib/genlayer/transactions').ReviewQuote
  signal?: AbortSignal
  feeProfile?: import('@/lib/genlayer/fees').FeeProfileEntry
}

// ─── Wallet ──────────────────────────────────────────────────────────────────

export interface WalletState {
  address: string | null
  balance: string | null
  isConnected: boolean
}

// ─── Templates ───────────────────────────────────────────────────────────────

export type TemplateCategory = 'oracle' | 'defi' | 'governance' | 'utility' | 'example'
export type TemplateDifficulty = 'beginner' | 'intermediate' | 'advanced'

export interface ContractTemplate {
  id: string
  name: string
  description: string
  source: string
  category: TemplateCategory
  difficulty: TemplateDifficulty
  tags: string[]
}

// ─── Deployment History ──────────────────────────────────────────────────────

export interface DeploymentRecord {
  address: string
  contractName: string
  network: NetworkId
  deployedAt: number
  txHash?: string
  constructorParams?: Record<string, unknown>
}
