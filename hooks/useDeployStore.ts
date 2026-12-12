import { create } from 'zustand'
import type { NetworkId, ParsedContract, DeployState, DeployLog, DeployResult, WalletState } from '@/types'
import { DEFAULT_NETWORK } from '@/lib/genlayer/networks'
import { defaultArgument, encodeArgument } from '@/lib/genlayer/arguments'
import type { RuntimeSchema } from '@/lib/genlayer/validation'

// ─── Store Shape ──────────────────────────────────────────────────────────────

interface DeployStore {
  // Contract
  contractSource: string
  parsedContract: ParsedContract | null
  constructorArgs: Record<string, string>
  argumentContract: ParsedContract | null
  runtimeCheck: { source: string; network: NetworkId; schema: RuntimeSchema } | null

  // Network
  selectedNetwork: NetworkId

  // Wallet (connection state only: signing happens in the user's wallet)
  wallet: WalletState

  // Deploy state
  deploy: DeployState

  // Actions: Contract
  setContractSource: (source: string) => void
  setParsedContract: (contract: ParsedContract | null) => void
  setConstructorArg: (name: string, value: string) => void
  resetConstructorArgs: () => void
  setRuntimeCheck: (check: DeployStore['runtimeCheck']) => void

  // Actions: Network
  setSelectedNetwork: (id: NetworkId) => void

  // Actions: Wallet
  setWallet: (wallet: Partial<WalletState>) => void
  clearWallet: () => void

  // Actions: Deploy
  addLog: (log: Omit<DeployLog, 'id' | 'timestamp'>) => void
  setDeployStatus: (status: DeployState['status']) => void
  setDeployResult: (result: DeployResult) => void
  setDeployError: (error: string) => void
  resetDeploy: () => void
}

// ─── Initial State ────────────────────────────────────────────────────────────

const initialWallet: WalletState = {
  address: null,
  balance: null,
  isConnected: false,
}

const initialDeploy: DeployState = {
  status: 'idle',
  logs: [],
  result: null,
  error: null,
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const useDeployStore = create<DeployStore>((set) => ({
  contractSource: '',
  parsedContract: null,
  constructorArgs: {},
  argumentContract: null,
  runtimeCheck: null,
  selectedNetwork: DEFAULT_NETWORK,
  wallet: initialWallet,
  deploy: initialDeploy,

  // Contract actions
  setContractSource: (source) => set({ contractSource: source }),
  setParsedContract: (contract) => set(state => {
    // An incomplete edit hides the outline but retains the last valid argument
    // shape. A subsequent valid parse can preserve compatible user input.
    if (!contract?.className) return { parsedContract: contract }
    const previous = state.argumentContract
    const constructorArgs = Object.fromEntries(contract.constructorParams.map(param => {
      const prior = previous?.constructorParams.find(candidate => candidate.name === param.name)
      const value = state.constructorArgs[param.name]
      if (previous?.className === contract.className && prior?.type === param.type && prior?.rawType === param.rawType && value !== undefined) {
        try { encodeArgument(value, param); return [param.name, value] } catch { /* Use the new declaration's default. */ }
      }
      return [param.name, defaultArgument(param)]
    }))
    return { parsedContract: contract, argumentContract: contract, constructorArgs }
  }),
  setConstructorArg: (name, value) =>
    set((state) => ({
      constructorArgs: { ...state.constructorArgs, [name]: value },
    })),
  resetConstructorArgs: () => set({ constructorArgs: {} }),
  setRuntimeCheck: runtimeCheck => set({ runtimeCheck }),

  // Network actions
  setSelectedNetwork: (id) => set({ selectedNetwork: id }),

  // Wallet actions
  setWallet: (wallet) =>
    set((state) => ({
      wallet: { ...state.wallet, ...wallet },
    })),
  clearWallet: () => set({ wallet: initialWallet }),

  // Deploy actions
  addLog: (log) =>
    set((state) => ({
      deploy: {
        ...state.deploy,
        logs: [
          ...state.deploy.logs,
          { ...log, id: crypto.randomUUID(), timestamp: Date.now() },
        ],
      },
    })),
  setDeployStatus: (status) =>
    set((state) => ({ deploy: { ...state.deploy, status } })),
  setDeployResult: (result) =>
    set((state) => ({
      deploy: { ...state.deploy, status: result.outcome === 'finalized' ? 'success' : 'pending', result, error: null },
    })),
  setDeployError: (error) =>
    set((state) => ({
      deploy: { ...state.deploy, status: 'error', error },
    })),
  resetDeploy: () => set({ deploy: initialDeploy }),
}))
