import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  recoveryCapabilities,
  recoverTransaction,
  refreshRecoveryReceipts,
  topUpBudgetEstimate
} from '@/lib/genlayer/recovery'
import type { TransactionFeeEstimate } from 'genlayer-js/types'
import { chains } from 'genlayer-js'
import { deploymentFingerprint, getSdkChain } from '@/lib/genlayer/chains'
import { verifyNetwork } from '@/lib/genlayer/capabilities'
import { readEnvironmentIdentity } from '@/lib/genlayer/environment'
import { NETWORKS } from '@/lib/genlayer/networks'
import { asWalletProvider } from '@/lib/genlayer/provider'
import { createReadClient, createSignerClientWithProvider } from '@/lib/genlayer/client'
import { transactionKey, type TransactionRecord } from '@/lib/genlayer/transaction-store'

vi.mock('@/lib/genlayer/capabilities', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/genlayer/capabilities')>()),
  verifyNetwork: vi.fn()
}))
vi.mock('@/lib/genlayer/environment', () => ({ readEnvironmentIdentity: vi.fn() }))
vi.mock('@/lib/genlayer/client', () => ({
  createReadClient: vi.fn(),
  createSignerClientWithProvider: vi.fn(),
  checkedHash: (value: string) => value,
  checkedAddress: (value: string) => value
}))

const hash = `0x${'1'.repeat(64)}` as const
const account = `0x${'2'.repeat(40)}` as const
const transaction: TransactionRecord = {
  version: 1,
  id: transactionKey('studionet', hash),
  hash,
  networkId: 'studionet',
  deploymentId: 'studionet:consensus-v0.6',
  account,
  kind: 'write',
  createdAt: 1,
  updatedAt: 1,
  phase: 'decided',
  successful: false,
  fees: { deposit: '100', value: '0', source: 'network', posture: 'low', distribution: {} }
}
let activeDecision: string
const client = {
  chain: chains.studionet,
  getTransaction: vi.fn(async () => ({
    sender: account,
    statusName: 'ACCEPTED',
    lifecycle: { state: 'decided' }
  })),
  advanced: {
    getTransactionLifecycle: vi.fn(async () => ({
      decisionActive: true,
      decisionId: activeDecision
    }))
  },
  canAppeal: vi.fn(async () => true),
  getAppealCharge: vi.fn(async () => 100n),
  estimateTransactionFees: vi.fn(async () => {
    throw new Error('No supported top-up quote')
  })
}
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(verifyNetwork).mockImplementation(async (networkId) => ({
    networkId,
    deploymentId: NETWORKS[networkId].deploymentId,
    chainId: NETWORKS[networkId].chainId,
    deploymentFingerprint: 'verified',
    checkedAt: 1,
    feesEnabled: true,
    feeConfig: {}
  }))
  vi.mocked(readEnvironmentIdentity).mockResolvedValue('isolated-environment')
  activeDecision = `0x${'3'.repeat(64)}`
  client.getTransaction.mockResolvedValue({
    sender: account,
    statusName: 'ACCEPTED',
    lifecycle: { state: 'decided' }
  })
  vi.mocked(createReadClient).mockResolvedValue(
    client as unknown as Awaited<ReturnType<typeof createReadClient>>
  )
})

describe('recovery signing boundaries', () => {
  it('adds budget without extending the existing appeal or rotation schedule', () => {
    const estimate: TransactionFeeEstimate = {
      feeValue: 1200n,
      policy: {
        enabled: true,
        genPerTimeUnit: 1n,
        storageUnitPrice: 1n,
        receiptGasPrice: 1n,
        executionBudgetFloor: 1n
      },
      distribution: {
        leaderTimeunitsAllocation: 100n,
        validatorTimeunitsAllocation: 200n,
        appealRounds: 1n,
        rotations: [0n, 0n],
        executionBudgetPerRound: 1000n,
        executionConsumed: 0n,
        totalMessageFees: 0n,
        maxPriceGenPerTimeUnit: 2n,
        storageFeeMaxGasPrice: 2n,
        receiptFeeMaxGasPrice: 2n
      }
    }
    const topUp = topUpBudgetEstimate(estimate)
    expect(topUp.distribution).toMatchObject({
      appealRounds: 0n,
      rotations: [],
      leaderTimeunitsAllocation: 0n,
      validatorTimeunitsAllocation: 0n,
      executionBudgetPerRound: 1000n,
      maxPriceGenPerTimeUnit: 2n
    })
    expect(topUp.feeValue).toBe(estimate.feeValue)
    expect(estimate.distribution.rotations).toEqual([0n, 0n])
  })
  it('records a reverted recovery independently of a successful original action', async () => {
    const original: TransactionRecord = {
      ...transaction,
      phase: 'finalized',
      successful: true,
      consensusOutcome: 'accepted',
      recoveryHashes: [{ action: 'top-up', hash, submittedAt: 1 }]
    }
    const refreshed = await refreshRecoveryReceipts(
      original,
      vi.fn(async () => ({
        transactionHash: hash,
        from: account,
        to: chains.studionet.consensusMainContract!.address,
        status: '0x0',
        revertReason: 'InvalidTransactionStatus'
      }))
    )
    expect(refreshed.successful).toBe(true)
    expect(refreshed.phase).toBe('finalized')
    expect(refreshed.recoveryHashes?.[0]).toMatchObject({
      status: 'failed',
      error: 'InvalidTransactionStatus'
    })
  })
  it('confirms recovery only from a matching sender and receipt identity', async () => {
    const original: TransactionRecord = {
      ...transaction,
      recoveryHashes: [{ action: 'appeal', hash, submittedAt: 1 }]
    }
    const missing = await refreshRecoveryReceipts(
      original,
      vi.fn(async () => ({ transactionHash: `0x${'4'.repeat(64)}`, from: account, status: '0x1' }))
    )
    expect(missing.recoveryHashes?.[0].status).toBe('submitted')
    const confirmed = await refreshRecoveryReceipts(
      original,
      vi.fn(async () => ({ transactionHash: hash, from: account, to: chains.studionet.consensusMainContract!.address, status: '0x1' }))
    )
    expect(confirmed.recoveryHashes?.[0].status).toBe('confirmed')
  })
  it('does not enable unknown top-up capability', async () => {
    expect(await recoveryCapabilities(transaction)).toMatchObject({
      cancel: false,
      appealCharge: 100n,
      decisionId: activeDecision
    })
    expect((await recoveryCapabilities(transaction)).topUp).toBeUndefined()
    expect(client.estimateTransactionFees).not.toHaveBeenCalled()
  })
  it('rejects a transaction whose submitter differs from the recorded account', async () => {
    client.getTransaction.mockResolvedValue({
      sender: `0x${'4'.repeat(40)}` as typeof account,
      statusName: 'ACCEPTED',
      lifecycle: { state: 'decided' }
    })
    await expect(recoveryCapabilities(transaction)).rejects.toThrow('recorded submitter')
    expect(client.canAppeal).not.toHaveBeenCalled()
  })
  it('does not offer recovery after protocol finality when execution details are missing', async () => {
    client.getTransaction.mockResolvedValue({
      sender: account,
      statusName: 'FINALIZED',
      lifecycle: { state: 'decided' }
    })
    expect(await recoveryCapabilities(transaction)).toEqual({ cancel: false })
    expect(client.canAppeal).not.toHaveBeenCalled()
  })
  it('requires another review when the active appeal decision changes', async () => {
    const request = vi.fn(async ({ method }: { method: string }) =>
      method === 'eth_chainId' ? '0xf22f' : [account]
    )
    await expect(
      recoverTransaction(transaction, 'appeal', { request }, async () => {
        activeDecision = `0x${'5'.repeat(64)}`
        return { action: 'approve' }
      })
    ).rejects.toThrow('active decision or appeal charge changed')
    expect(createSignerClientWithProvider).not.toHaveBeenCalled()
    expect(request.mock.calls.some(([input]) => input.method === 'eth_sendTransaction')).toBe(false)
  })

  it.each(['testnet-clarke', 'testnet-bradbury'] as const)(
    'denies every recovery initiation before contacting %s or the wallet', async (networkId) => {
      const request = vi.fn()
      const review = vi.fn()
      for (const action of ['appeal', 'top-up', 'cancel'] as const) {
        await expect(recoverTransaction({ ...transaction, networkId, deploymentId: NETWORKS[networkId].deploymentId },
          action, { request }, review)).rejects.toThrow(/unavailable|qualification/i)
      }
      expect(verifyNetwork).not.toHaveBeenCalled()
      expect(request).not.toHaveBeenCalled()
      expect(review).not.toHaveBeenCalled()
    }
  )

  it('rejects a mismatched recovery record before consulting the wallet or RPC', async () => {
    const request = vi.fn()
    await expect(recoverTransaction({ ...transaction, deploymentId: NETWORKS['studio-dev'].deploymentId },
      'appeal', { request }, vi.fn())).rejects.toThrow('recorded recovery deployment')
    expect(verifyNetwork).not.toHaveBeenCalled()
    expect(request).not.toHaveBeenCalled()
  })

  it('keeps the original reference when the stored fingerprint differs from the live deployment', async () => {
    const request = vi.fn()
    await expect(recoverTransaction({ ...transaction, deploymentFingerprint: 'previous' },
      'appeal', { request }, vi.fn())).rejects.toThrow('recorded consensus deployment changed')
    expect(request).not.toHaveBeenCalled()
    expect(createReadClient).not.toHaveBeenCalled()
  })

  it.each(['reset', 'target', 'signer chain', 'deposit'] as const)(
    'rejects recovery intent changes at handoff: %s', async (scenario) => {
      const request = vi.fn(async ({ method }: { method: string }) =>
        method === 'eth_chainId' ? '0xf22f' : [account]
      )
      vi.mocked(createSignerClientWithProvider).mockImplementationOnce(async (_networkId, _account, provider) => ({
        chain: scenario === 'signer chain' ? chains.studioDevnet : chains.studionet,
        appealTransaction: async () => {
          if (scenario === 'reset') vi.mocked(readEnvironmentIdentity).mockResolvedValue('reset-environment')
          return asWalletProvider(provider).request({ method: 'eth_sendTransaction', params: [{
            from: account,
            to: scenario === 'target' ? account : chains.studionet.consensusMainContract!.address,
            value: scenario === 'deposit' ? '0x65' : '0x64'
          }] })
        }
      }) as unknown as Awaited<ReturnType<typeof createSignerClientWithProvider>>)
      const expected = { reset: /environment changed/, target: /consensus target/, 'signer chain': /deployment|chain/i, deposit: /reviewed deposit/ }
      await expect(recoverTransaction(transaction, 'appeal', { request }, async () => ({ action: 'approve' })))
        .rejects.toThrow(expected[scenario])
      expect(request.mock.calls.some(([input]) => input.method === 'eth_sendTransaction')).toBe(false)
    }
  )
})

it.each(['testnet-clarke', 'testnet-bradbury'] as const)('rejects the sibling %s recovery reader and receipt target', async (id) => {
  const sibling = id === 'testnet-clarke' ? 'testnet-bradbury' : 'testnet-clarke'
  const chain = getSdkChain(id), wrong = getSdkChain(sibling)
  const evidence = { networkId: id, deploymentId: NETWORKS[id].deploymentId, chainId: 4221,
    deploymentFingerprint: deploymentFingerprint(chain), checkedAt: 1, feesEnabled: true }
  vi.mocked(verifyNetwork).mockResolvedValue(evidence)
  const original = { ...transaction, id: transactionKey(id, hash), networkId: id, deploymentId: evidence.deploymentId,
    deploymentFingerprint: evidence.deploymentFingerprint, recoveryHashes: [{ action: 'appeal', hash, submittedAt: 1 }] }
  vi.mocked(createReadClient).mockResolvedValue({ ...client, chain: wrong } as unknown as Awaited<ReturnType<typeof createReadClient>>)
  const lookup = vi.fn(async () => null)
  expect((await refreshRecoveryReceipts(original, lookup)).recoveryHashes?.[0].status).toBe('submitted')
  expect(lookup).not.toHaveBeenCalled()
  vi.mocked(createReadClient).mockResolvedValue({ ...client, chain } as unknown as Awaited<ReturnType<typeof createReadClient>>)
  const foreign = vi.fn(async () => ({
    transactionHash: hash, from: account, to: wrong.consensusMainContract!.address, status: '0x1'
  }))
  expect((await refreshRecoveryReceipts(original, foreign)).recoveryHashes?.[0].status).toBe('submitted')
  expect(foreign).toHaveBeenCalledOnce()
})

describe.each(['testnet-clarke', 'testnet-bradbury'] as const)('%s recovery initiation deployment binding', (id) => {
  it.each(['initial evidence', 'capability reader', 'post-review evidence', 'signer client', 'wallet evidence', 'wallet target'] as const)(
    'rejects a sibling at the %s boundary without handing a transaction to the wallet', async (stage) => {
      const siblingId = id === 'testnet-clarke' ? 'testnet-bradbury' : 'testnet-clarke'
      const selected = getSdkChain(id)
      const sibling = getSdkChain(siblingId)
      const selectedEvidence = {
        networkId: id,
        deploymentId: NETWORKS[id].deploymentId,
        deploymentFingerprint: deploymentFingerprint(selected),
        chainId: 4221, checkedAt: 1, feesEnabled: true
      }
      const siblingEvidence: Awaited<ReturnType<typeof verifyNetwork>> = {
        ...selectedEvidence,
        networkId: siblingId,
        deploymentId: NETWORKS[siblingId].deploymentId,
        deploymentFingerprint: deploymentFingerprint(sibling)
      }
      const recorded: TransactionRecord = {
        ...transaction,
        id: transactionKey(id, hash),
        networkId: id,
        deploymentId: selectedEvidence.deploymentId,
        deploymentFingerprint: selectedEvidence.deploymentFingerprint
      }
      expect(selected.id).toBe(sibling.id)
      expect(selectedEvidence.deploymentFingerprint).not.toBe(siblingEvidence.deploymentFingerprint)
      let reviewed = false
      let preparing = false
      vi.mocked(verifyNetwork).mockImplementation(async () => {
        const mismatched = stage === 'initial evidence' ||
          (stage === 'post-review evidence' && reviewed) ||
          (stage === 'wallet evidence' && preparing)
        return mismatched ? siblingEvidence : selectedEvidence
      })
      vi.mocked(createReadClient).mockResolvedValue({
        ...client, chain: stage === 'capability reader' ? sibling : selected
      } as unknown as Awaited<ReturnType<typeof createReadClient>>)
      const request = vi.fn(async ({ method }: { method: string }) => {
        if (method === 'eth_chainId') return '0x107d'
        if (method === 'eth_accounts') return [account]
        throw new Error('Unexpected request to the synthetic wallet')
      })
      vi.mocked(createSignerClientWithProvider).mockImplementation(async (_network, _account, provider) => ({
        chain: stage === 'signer client' ? sibling : selected,
        appealTransaction: async () => {
          preparing = true
          const target = stage === 'wallet target' ? sibling : selected
          return asWalletProvider(provider).request({ method: 'eth_sendTransaction', params: [{
            from: account,
            to: target.consensusMainContract!.address,
            value: '0x64'
          }] })
        }
      }) as unknown as Awaited<ReturnType<typeof createSignerClientWithProvider>>)
      const review = vi.fn(async () => {
        reviewed = true
        return { action: 'approve' as const }
      })
      const network = NETWORKS[id]
      const originallyEnabled = network.writeEnabled
      expect(originallyEnabled).toBe(false)
      // Exercise the otherwise disabled branch solely with synthetic readers and connector.
      network.writeEnabled = true
      try {
        await expect(recoverTransaction(recorded, 'appeal', { request }, review))
          .rejects.toThrow(/consensus deployment|consensus target/)
        expect(request.mock.calls.some(([input]) => input.method === 'eth_sendTransaction')).toBe(false)
        if (stage === 'initial evidence' || stage === 'capability reader') {
          expect(review).not.toHaveBeenCalled()
          expect(createSignerClientWithProvider).not.toHaveBeenCalled()
          expect(client.getTransaction).not.toHaveBeenCalled()
        } else {
          expect(review).toHaveBeenCalledWith(expect.objectContaining({
            networkId: id,
            deploymentId: selectedEvidence.deploymentId,
            deploymentFingerprint: selectedEvidence.deploymentFingerprint
          }))
        }
        if (stage === 'post-review evidence') expect(createSignerClientWithProvider).not.toHaveBeenCalled()
        if (stage === 'wallet evidence' || stage === 'wallet target') expect(preparing).toBe(true)
      } finally {
        network.writeEnabled = originallyEnabled
        vi.mocked(createSignerClientWithProvider).mockReset()
      }
    }
  )
})
