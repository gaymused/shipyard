import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  recoveryCapabilities,
  recoverTransaction,
  refreshRecoveryReceipts,
  topUpBudgetEstimate
} from '@/lib/genlayer/recovery'
import type { TransactionFeeEstimate } from 'genlayer-js/types'
import { createReadClient, createSignerClientWithProvider } from '@/lib/genlayer/client'
import { transactionKey, type TransactionRecord } from '@/lib/genlayer/transaction-store'

vi.mock('@/lib/genlayer/capabilities', () => ({
  verifyNetwork: vi.fn(async () => ({ deploymentFingerprint: 'verified', feeConfig: {} }))
}))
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
      vi.fn(async () => ({ transactionHash: hash, from: account, status: '0x1' }))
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
})
