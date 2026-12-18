import { describe, expect, it, vi } from 'vitest'
import { createClient, chains } from 'genlayer-js'
import { TransactionStatus, ExecutionResult } from 'genlayer-js/types'
import { CalldataAddress } from 'genlayer-js/types'
import type { GenLayerTransaction, TransactionFeeEstimate } from 'genlayer-js/types'
import {
  executeTransaction,
  normalizeTransaction,
  trackTransaction,
  type TransactionDependencies,
  type TransactionIntent
} from '@/lib/genlayer/transactions'
import {
  readTransactions,
  saveTransaction,
  transactionKey,
  type TransactionRecord
} from '@/lib/genlayer/transaction-store'
import type { GenLayerClient } from '@/lib/genlayer/client'
import { asWalletProvider, type WalletProvider } from '@/lib/genlayer/provider'
import { readCachedSource } from '@/lib/genlayer/source-cache'
import { NETWORKS } from '@/lib/genlayer/networks'
import { deploymentFingerprint, getSdkChain } from '@/lib/genlayer/chains'
import { assertFeeProfileDeployment } from '@/lib/genlayer/fees'

const hash = `0x${'1'.repeat(64)}` as const
const account = `0x${'2'.repeat(40)}` as const
const contract = `0x${'3'.repeat(40)}` as const
const fees: TransactionFeeEstimate = {
  distribution: {
    leaderTimeunitsAllocation: 100n,
    validatorTimeunitsAllocation: 200n,
    appealRounds: 1n,
    executionBudgetPerRound: 1000n,
    executionConsumed: 0n,
    totalMessageFees: 0n,
    rotations: [0n, 0n],
    maxPriceGenPerTimeUnit: 2n,
    storageFeeMaxGasPrice: 2n,
    receiptFeeMaxGasPrice: 2n
  },
  feeValue: 1000n,
  policy: {
    enabled: true,
    genPerTimeUnit: 1n,
    storageUnitPrice: 1n,
    receiptGasPrice: 1n,
    executionBudgetFloor: 100n
  }
}
const finalized: GenLayerTransaction = {
  sender: account,
  statusName: TransactionStatus.FINALIZED,
  txExecutionResultName: ExecutionResult.FINISHED_WITH_RETURN,
  lifecycle: { state: 'finalized', outcome: 'accepted' },
  txDataDecoded: { type: 'deploy', contractAddress: contract }
}
const intent: TransactionIntent = {
  kind: 'deploy',
  networkId: 'studionet',
  account,
  code: '# source',
  contractName: 'Example',
  args: []
}
function fixture(receipt = finalized) {
  const events: string[] = []
  const persisted: TransactionRecord[] = []
  const provider: WalletProvider = {
    request: vi.fn(async (request) =>
      request.method === 'eth_chainId'
        ? '0xf22f'
        : request.method === 'eth_accounts'
          ? [account]
          : hash
    )
  }
  const client = {
    ...createClient({ chain: chains.studionet }),
    estimateTransactionFees: vi.fn(async () => structuredClone(fees)),
    getTransaction: vi.fn(async () => {
      events.push('read')
      return receipt
    }),
    deployContract: vi.fn(async (_args: Parameters<GenLayerClient['deployContract']>[0]) => hash),
    getContractCode: vi.fn(async () => '# source'),
    getContractCodeBytes: vi.fn(async () => new TextEncoder().encode('# source')),
    getContractSchema: vi.fn(async () => ({
      ctor: { params: [], kwparams: {} },
      methods: {
        set: {
          params: [['value', 'int'] as ['value', 'int']],
          kwparams: {},
          readonly: false,
          payable: false,
          ret: 'null' as const
        }
      }
    }))
  }
  const deps: TransactionDependencies = {
    verify: vi.fn(async (networkId) => ({
      networkId,
      deploymentId: 'studionet:consensus-v0.6',
      deploymentFingerprint: 'studio',
      checkedAt: 1000,
      chainId: 61999,
      feesEnabled: true
    })),
    signer: vi.fn(async () => client),
    reader: vi.fn(async () => client),
    now: () => 1000,
    persist: (item) => {
      events.push(`save:${item.phase}`)
      persisted.push(structuredClone(item))
    },
    sleep: async () => {},
    receipt: async () => ({})
  }
  const review = vi.fn(async () => ({ action: 'approve' as const }))
  return { client, provider, deps, persisted, events, review }
}

it.each([
  ['testnet-clarke', true], ['testnet-clarke', false],
  ['testnet-bradbury', true], ['testnet-bradbury', false]
] as const)('requires a wallet-observed settlement hash for %s (captured=%s)', async (networkId, captured) => {
  const f = fixture()
  const network = NETWORKS[networkId]
  const original = network.writeEnabled
  f.client.chain = getSdkChain(networkId)
  const sdkHash = `0x${'8'.repeat(64)}` as const
  vi.mocked(f.provider.request).mockImplementation(async ({ method }) =>
    method === 'eth_chainId' ? '0x107d' : method === 'eth_accounts' ? [account] : hash)
  vi.mocked(f.deps.verify).mockResolvedValue({ networkId, deploymentId: network.deploymentId,
    deploymentFingerprint: deploymentFingerprint(getSdkChain(networkId)), checkedAt: 1000, chainId: 4221, feesEnabled: true })
  const settlementRpc = vi.fn(async () => null)
  f.deps.settlementRpc = settlementRpc
  vi.mocked(f.deps.signer).mockImplementation(async (_network, _account, provider) => {
    f.client.deployContract.mockImplementation(async () => {
      if (captured) await asWalletProvider(provider).request({ method: 'eth_sendTransaction',
        params: [{ to: f.client.chain.consensusMainContract!.address }] })
      return sdkHash
    })
    return f.client
  })
  network.writeEnabled = true
  try {
    const execution = executeTransaction({ ...intent, networkId }, { provider: f.provider, reviewQuote: f.review }, f.deps)
    if (captured) {
      await expect(execution).resolves.toMatchObject({ hash, hashKind: 'settlement', phase: 'unresolved' })
      expect(settlementRpc).toHaveBeenCalledWith(network.chainRpcUrl, 'eth_getTransactionReceipt', [hash], undefined)
    } else {
      await expect(execution).rejects.toThrow('wallet submission hash was not recorded')
      expect(settlementRpc).not.toHaveBeenCalled()
    }
    expect(f.persisted.every(item => item.hash === hash)).toBe(true)
    expect(f.client.getTransaction).not.toHaveBeenCalled()
  } finally {
    network.writeEnabled = original
  }
})

it.each(['testnet-clarke', 'testnet-bradbury'] as const)(
  'blocks %s deployment, writes and fee review before wallet access',
  async (networkId) => {
    const f = fixture()
    for (const kind of ['deploy', 'write'] as const) {
      await expect(executeTransaction({ ...intent, kind, networkId },
        { provider: f.provider, reviewQuote: f.review }, f.deps)).rejects.toThrow('Transaction execution is unavailable')
    }
    expect(f.deps.verify).not.toHaveBeenCalled()
    expect(f.provider.request).not.toHaveBeenCalled()
    expect(f.review).not.toHaveBeenCalled()
  }
)

it.each(['testnet-clarke', 'testnet-bradbury'] as const)(
  'rejects sibling %s evidence at fee, preparation, approval and wallet handoff',
  async (networkId) => {
    const sibling: typeof networkId = networkId === 'testnet-clarke' ? 'testnet-bradbury' : 'testnet-clarke'
    const selectedChain = getSdkChain(networkId), siblingChain = getSdkChain(sibling)
    const observation = {
      networkId, deploymentId: NETWORKS[networkId].deploymentId,
      chainId: 4221, checkedAt: 1000, feesEnabled: true, deploymentFingerprint: deploymentFingerprint(selectedChain)
    }
    const other: Awaited<ReturnType<TransactionDependencies['verify']>> = { ...observation, networkId: sibling, deploymentId: NETWORKS[sibling].deploymentId,
      deploymentFingerprint: deploymentFingerprint(siblingChain) }
    expect(() => assertFeeProfileDeployment({ version: 1, network: sibling, chainId: 4221, methods: {} }, networkId))
      .toThrow('different deployment')
    expect(() => assertFeeProfileDeployment({ version: 1, chainId: 4221, methods: {} }, networkId))
      .toThrow('must name')
    expect(() => assertFeeProfileDeployment({ version: 1, network: networkId, chainId: 4221, methods: {} }, networkId))
      .not.toThrow()
    const setting = NETWORKS[networkId]
    expect(setting.writeEnabled).toBe(false)
    setting.writeEnabled = true // Exercise the internal sequence against a synthetic connector only.
    try {
      for (const stage of ['initial', 'client', 'approval', 'wallet-evidence', 'wallet-target'] as const) {
        const f = fixture()
        f.client.chain = stage === 'client' ? siblingChain : selectedChain
        let observations = 0
        vi.mocked(f.deps.verify).mockImplementation(async () => {
          observations++
          return stage === 'initial' || (stage === 'approval' && observations === 2) ||
            (stage === 'wallet-evidence' && observations === 3) ? other : observation
        })
        vi.mocked(f.provider.request).mockImplementation(async ({ method }) =>
          method === 'eth_chainId' ? '0x107d' : method === 'eth_accounts' ? [account] : hash)
        vi.mocked(f.deps.signer).mockImplementation(async (_network, _account, provider) => {
          f.client.deployContract.mockImplementation(async () => {
            const target = stage === 'wallet-target' ? siblingChain : selectedChain
            await asWalletProvider(provider).request({ method: 'eth_sendTransaction',
              params: [{ to: target.consensusMainContract!.address }] })
            return hash
          })
          return f.client
        })
        await expect(executeTransaction({ ...intent, networkId }, { provider: f.provider, reviewQuote: f.review }, f.deps))
          .rejects.toThrow(/consensus deployment/)
        expect(f.provider.request).not.toHaveBeenCalledWith(expect.objectContaining({ method: 'eth_sendTransaction' }))
        expect(f.persisted).toHaveLength(0)
        if (stage === 'initial' || stage === 'client') expect(f.review).not.toHaveBeenCalled()
        else expect(f.review).toHaveBeenCalledWith(expect.objectContaining({
          networkId, deploymentId: observation.deploymentId, deploymentFingerprint: observation.deploymentFingerprint
        }))
      }
    } finally {
      setting.writeEnabled = false
    }
  }
)

describe('transaction submission and outcomes', () => {
  it('requires explicit permission renewal after wallet error 4100 without retrying or inventing a submission', async () => {
    const f = fixture()
    let sends = 0
    const originalRequest = f.provider.request
    f.provider.request = async (request) => {
      if (request.method !== 'eth_sendTransaction') return originalRequest(request)
      sends++
      throw Object.assign(new Error('Account is not authorized on this chain.'), { code: 4100 })
    }
    f.deps.signer = async (_network, _account, provider) => ({
      ...f.client,
      deployContract: async () =>
        (await asWalletProvider(provider).request({
          method: 'eth_sendTransaction',
          params: [{}]
        })) as `0x${string}`
    })
    await expect(
      executeTransaction(intent, { provider: f.provider, reviewQuote: f.review }, f.deps)
    ).rejects.toThrow(/renew wallet permissions/)
    expect(sends).toBe(1)
    expect(f.review).toHaveBeenCalledTimes(1)
    expect(f.persisted).toHaveLength(0)
  })
  it('blocks an action bound to a previous runtime identity before requesting a signature', async () => {
    const f = fixture()
    f.deps.environmentIdentity = vi.fn(async () => 'studionet:new-runtime')
    await expect(
      executeTransaction(
        { ...intent, expectedEnvironmentId: 'studionet:old-runtime' },
        {
          provider: f.provider,
          reviewQuote: f.review
        },
        f.deps
      )
    ).rejects.toThrow(/changed or reset/)
    expect(f.review).not.toHaveBeenCalled()
    expect(f.client.deployContract).not.toHaveBeenCalled()
    expect(f.persisted).toHaveLength(0)
  })
  it('rechecks the bound identity after review and blocks a reset before submission', async () => {
    const f = fixture()
    let current = 'studionet:original-runtime'
    f.deps.environmentIdentity = vi.fn(async () => current)
    await expect(
      executeTransaction(
        { ...intent, expectedEnvironmentId: current },
        {
          provider: f.provider,
          reviewQuote: async () => {
            current = 'studionet:reset-runtime'
            return { action: 'approve' }
          }
        },
        f.deps
      )
    ).rejects.toThrow(/changed or reset/)
    expect(f.client.deployContract).not.toHaveBeenCalled()
    expect(f.persisted).toHaveLength(0)
  })
  it('does not confuse a finalized VM return with accepted consensus', () => {
    const previous = {
      version: 1,
      id: transactionKey('studionet', hash),
      hash,
      networkId: 'studionet',
      deploymentId: 'studionet:consensus-v0.6',
      account,
      kind: 'write',
      contractAddress: contract,
      createdAt: 1,
      updatedAt: 1,
      phase: 'submitted',
      successful: false,
      fees: { deposit: '1', value: '0', source: 'network', posture: 'low', distribution: {} }
    } as TransactionRecord
    const rejected = normalizeTransaction(previous, {
      ...finalized,
      lifecycle: { state: 'finalized', outcome: 'undetermined' }
    })
    expect(rejected).toMatchObject({
      phase: 'failed',
      successful: false,
      consensusOutcome: 'undetermined',
      executionResultName: 'FINISHED_WITH_RETURN'
    })
    expect(rejected.error).toContain('not accepted')
    expect(
      normalizeTransaction(previous, { ...finalized, lifecycle: { state: 'finalized' } })
    ).toMatchObject({ phase: 'unresolved', successful: false })
    expect(normalizeTransaction(previous, finalized)).toMatchObject({
      phase: 'finalized',
      successful: true,
      consensusOutcome: 'accepted'
    })
  })
  it('ends tracking when a Studio settlement receipt reverted before consensus', async () => {
    const f = fixture()
    const submitted = await executeTransaction(
      intent,
      { provider: f.provider, reviewQuote: f.review },
      f.deps
    )
    f.client.getTransaction.mockRejectedValue(new Error('Unknown stored transaction status'))
    f.deps.receipt = async () => ({ status: '0x0', revertReason: 'PhaseTimeoutOutOfBounds' })
    const result = await trackTransaction(
      { ...submitted, phase: 'unresolved', successful: false },
      {},
      f.deps
    )
    expect(result).toMatchObject({
      phase: 'failed',
      successful: false,
      statusName: 'SETTLEMENT_REVERTED',
      hash: submitted.hash
    })
    expect(result.error).toContain('PhaseTimeoutOutOfBounds')
  })
  it('quotes fees, rechecks them, persists submission before polling, and requires successful execution', async () => {
    const f = fixture()
    const result = await executeTransaction(
      intent,
      { provider: f.provider, reviewQuote: f.review },
      f.deps
    )
    expect(f.client.estimateTransactionFees).toHaveBeenCalledTimes(2)
    expect(f.client.deployContract.mock.calls[0][0]).toMatchObject({
      fees: { feeValue: 1000n, distribution: fees.distribution }
    })
    expect(f.events.indexOf('save:submitted')).toBeLessThan(f.events.indexOf('read'))
    expect(result).toMatchObject({
      phase: 'finalized',
      successful: true,
      contractAddress: contract
    })
  })
  it('preserves SDK address types while snapshotting reviewed constructor arguments', async () => {
    const f = fixture()
    const address = new CalldataAddress(new Uint8Array(20).fill(3))
    await executeTransaction(
      { ...intent, args: [address] },
      { provider: f.provider, reviewQuote: f.review },
      f.deps
    )
    const submitted = f.client.deployContract.mock.calls[0][0].args![0]
    expect(submitted).toBeInstanceOf(CalldataAddress)
    expect(submitted).not.toBe(address)
    expect((submitted as CalldataAddress).bytes).toEqual(address.bytes)
  })
  it('does not treat finalized contract errors as success', async () => {
    const f = fixture({ ...finalized, txExecutionResultName: ExecutionResult.FINISHED_WITH_ERROR })
    const result = await executeTransaction(
      intent,
      { provider: f.provider, reviewQuote: f.review },
      f.deps
    )
    expect(result).toMatchObject({ phase: 'failed', successful: false })
    expect(result.error).toContain('FINISHED_WITH_ERROR')
  })
  it('preserves the submitted ID when receipt reads fail', async () => {
    const f = fixture()
    f.client.getTransaction.mockRejectedValue(new Error('RPC unavailable'))
    const result = await executeTransaction(
      intent,
      { provider: f.provider, reviewQuote: f.review },
      f.deps
    )
    expect(result).toMatchObject({ hash, phase: 'unresolved', successful: false })
    expect(f.client.deployContract).toHaveBeenCalledOnce()
  })
  it('captures the wallet hash when the SDK throws after submission', async () => {
    const f = fixture()
    f.deps.signer = async (_network, _account, provider) => ({
      ...f.client,
      deployContract: async () => {
        await asWalletProvider(provider).request({ method: 'eth_sendTransaction', params: [{}] })
        throw new Error('Settlement receipt timed out')
      }
    })
    f.client.getTransaction.mockRejectedValue(new Error('RPC unavailable'))
    const result = await executeTransaction(
      intent,
      { provider: f.provider, reviewQuote: f.review },
      f.deps
    )
    expect(result).toMatchObject({ hash, phase: 'unresolved', successful: false })
    expect(f.persisted[0]).toMatchObject({ hash, phase: 'submitted' })
  })
  it('blocks submission if the consensus deployment changes during review', async () => {
    const f = fixture()
    const verified = await f.deps.verify('studionet')
    f.deps.verify = vi
      .fn()
      .mockResolvedValueOnce(verified)
      .mockResolvedValue({ ...verified, deploymentFingerprint: 'changed' })
    await expect(
      executeTransaction(intent, { provider: f.provider, reviewQuote: f.review }, f.deps)
    ).rejects.toThrow('consensus deployment does not match')
    expect(f.client.deployContract).not.toHaveBeenCalled()
  })
  it('requires a valid deployment address before declaring completion', async () => {
    const f = fixture({ ...finalized, txDataDecoded: undefined })
    const result = await executeTransaction(
      intent,
      { provider: f.provider, reviewQuote: f.review },
      f.deps
    )
    expect(result).toMatchObject({ phase: 'unresolved', successful: false })
    const recovered = normalizeTransaction(result, {
      ...finalized,
      txDataDecoded: undefined,
      recipient: contract
    })
    expect(recovered).toMatchObject({
      phase: 'finalized',
      successful: true,
      contractAddress: contract
    })
    expect(
      normalizeTransaction(result, { ...finalized, txExecutionResultName: undefined })
    ).toMatchObject({ phase: 'unresolved', successful: false })
    expect(
      normalizeTransaction(result, {
        ...finalized,
        txExecutionResultName: ExecutionResult.NOT_VOTED
      })
    ).toMatchObject({ phase: 'unresolved', successful: false })
  })
  it('requires a new review when the quoted deposit changes', async () => {
    const f = fixture()
    f.client.estimateTransactionFees
      .mockResolvedValue({ ...fees, feeValue: 2000n })
      .mockResolvedValueOnce(fees)
    await executeTransaction(intent, { provider: f.provider, reviewQuote: f.review }, f.deps)
    expect(f.review).toHaveBeenCalledTimes(2)
    expect(f.client.deployContract.mock.calls[0][0]).toMatchObject({ fees: { feeValue: 2000n } })
  })
  it('requires a fresh review when a quote expires before submission', async () => {
    const f = fixture()
    let now = 1000
    f.deps.now = () => now
    let reviews = 0
    await executeTransaction(
      intent,
      {
        provider: f.provider,
        reviewQuote: async () => {
          if (++reviews === 1) now += 61_000
          return { action: 'approve' }
        }
      },
      f.deps
    )
    expect(reviews).toBe(2)
    expect(f.client.deployContract).toHaveBeenCalledOnce()
  })
  it('does not submit if review is declined', async () => {
    const f = fixture()
    await expect(
      executeTransaction(
        intent,
        { provider: f.provider, reviewQuote: async () => ({ action: 'cancel' }) },
        f.deps
      )
    ).rejects.toThrow('Nothing was submitted')
    expect(f.client.deployContract).not.toHaveBeenCalled()
    expect(f.persisted).toEqual([])
  })
  it('does not open a submission request after the originating view is cancelled', async () => {
    const f = fixture()
    const controller = new AbortController()
    await expect(
      executeTransaction(
        intent,
        {
          provider: f.provider,
          signal: controller.signal,
          reviewQuote: async () => {
            controller.abort()
            return { action: 'approve' }
          }
        },
        f.deps
      )
    ).rejects.toThrow()
    expect(f.client.deployContract).not.toHaveBeenCalled()
  })
  it('rejects a changed wallet account before submission', async () => {
    const f = fixture()
    const review = async () => {
      f.provider.request = async (request) =>
        request.method === 'eth_chainId' ? '0xf22f' : [`0x${'4'.repeat(40)}`]
      return { action: 'approve' as const }
    }
    await expect(
      executeTransaction(intent, { provider: f.provider, reviewQuote: review }, f.deps)
    ).rejects.toThrow('account changed')
    expect(f.client.deployContract).not.toHaveBeenCalled()
  })
  it('does not infer successful final settlement from an accepted decision', () => {
    const f = fixture()
    const initial: TransactionRecord = {
      version: 1,
      id: transactionKey('studionet', hash),
      hash,
      networkId: 'studionet',
      deploymentId: 'studionet:consensus-v0.6',
      account,
      kind: 'deploy',
      createdAt: 1,
      updatedAt: 1,
      phase: 'submitted',
      successful: false,
      fees: { deposit: '1000', value: '0', source: 'network', posture: 'low', distribution: {} }
    }
    expect(
      normalizeTransaction(initial, {
        ...finalized,
        statusName: TransactionStatus.ACCEPTED,
        lifecycle: { state: 'decided', outcome: 'accepted' }
      })
    ).toMatchObject({ phase: 'decided', successful: false })
    expect(f.persisted).toEqual([])
  })
  it('resumes a recorded transaction without submitting another one', async () => {
    const f = fixture()
    f.client.getTransaction.mockRejectedValue(new Error('Temporary RPC failure'))
    const pending = await executeTransaction(
      intent,
      { provider: f.provider, reviewQuote: f.review },
      f.deps
    )
    f.client.getTransaction.mockResolvedValue(finalized)
    const recovered = await trackTransaction(pending, {}, f.deps)
    expect(recovered.successful).toBe(true)
    expect(f.client.deployContract).toHaveBeenCalledOnce()
  })
  it('blocks competing wallet requests while a review is open', async () => {
    const f = fixture()
    let release: ((value: { action: 'cancel' }) => void) | undefined
    const opened = new Promise<void>((resolve) => {
      const first = executeTransaction(
        intent,
        {
          provider: f.provider,
          reviewQuote: () => {
            resolve()
            return new Promise((done) => {
              release = done
            })
          }
        },
        f.deps
      )
      void first.catch(() => {})
    })
    await opened
    await expect(
      executeTransaction(intent, { provider: f.provider, reviewQuote: f.review }, f.deps)
    ).rejects.toThrow('Another wallet request')
    release?.({ action: 'cancel' })
    await Promise.resolve()
  })
})

describe('durable browser records', () => {
  it('does not migrate an ambiguous address-only source into either environment', () => {
    const data = new Map<string, string>([
      [`gendeploy:source:${contract}`, '# source'],
      [
        'gendeploy:deployments',
        JSON.stringify([
          { address: contract, network: 'studionet' },
          { address: contract, network: 'studio-dev' }
        ])
      ]
    ])
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value)
      }
    }
    expect(readCachedSource('studionet', contract, storage)).toBeNull()
    data.set('gendeploy:deployments', JSON.stringify([{ address: contract, network: 'studionet' }]))
    expect(readCachedSource('studio-dev', contract, storage)).toBeNull()
    expect(readCachedSource('studionet', contract, storage)).toBe('# source')
  })
  it('retains pending records and separates environments sharing an address', () => {
    const data = new Map<string, string>()
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value)
      }
    }
    const base: TransactionRecord = {
      version: 1,
      id: transactionKey('studionet', hash),
      hash,
      networkId: 'studionet',
      deploymentId: 'studionet:consensus-v0.6',
      account,
      kind: 'write',
      createdAt: 1,
      updatedAt: 1,
      phase: 'unresolved',
      successful: false,
      fees: { deposit: '0', value: '0', source: 'network', posture: 'low', distribution: {} }
    }
    saveTransaction(base, storage)
    saveTransaction(
      {
        ...base,
        networkId: 'studio-dev',
        deploymentId: 'studio-dev:consensus-v0.6',
        id: transactionKey('studio-dev', hash)
      },
      storage
    )
    expect(readTransactions(storage)).toHaveLength(2)
  })
})
