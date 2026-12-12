import { describe, expect, it } from 'vitest'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { chains } from 'genlayer-js'
import { createWalletClient, http, isAddress } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { createReadClient } from '@/lib/genlayer/client'
import { executeTransaction, trackTransaction, type ReviewQuote } from '@/lib/genlayer/transactions'
import { record } from '@/lib/genlayer/rpc'
import type { WalletProvider } from '@/lib/genlayer/provider'
import type { TransactionRecord } from '@/lib/genlayer/transaction-store'

// Opt-in test GEN only. The account is generated and funded separately, never a
// user's connector account. No private key or signed payload is logged.
describe.runIf(process.env.SHIPYARD_FUNDED_TESTS === '1')('funded Studionet qualification', () => {
  it('deploys, reads, writes, preserves recovery identity, and recognizes execution failure', async () => {
    const secret = JSON.parse(
      readFileSync('.qualification/studionet-test-account.json', 'utf8')
    ) as { privateKey: `0x${string}` }
    const account = privateKeyToAccount(secret.privateKey)
    const wallet = createWalletClient({ account, chain: chains.studionet, transport: http() })
    let approvedValue = 0n
    const provider: WalletProvider = {
      request: async ({ method, params }) => {
        if (method === 'eth_chainId') return '0xf22f'
        if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [account.address]
        if (method !== 'eth_sendTransaction')
          throw new Error(`Unexpected qualification wallet method: ${method}`)
        const tx = record(Array.isArray(params) ? params[0] : null)
        if (typeof tx.from !== 'string' || tx.from.toLowerCase() !== account.address.toLowerCase())
          throw new Error('Unexpected signing account')
        if (
          typeof tx.to !== 'string' ||
          !isAddress(tx.to) ||
          typeof tx.data !== 'string' ||
          !/^0x[0-9a-f]*$/i.test(tx.data)
        )
          throw new Error('Invalid qualification envelope')
        const value = BigInt(typeof tx.value === 'string' ? tx.value : 0)
        if (value > approvedValue) throw new Error('Submission exceeds the reviewed value')
        return wallet.sendTransaction({
          to: tx.to,
          data: tx.data as `0x${string}`,
          value,
          ...(typeof tx.gas === 'string' ? { gas: BigInt(tx.gas) } : {}),
        })
      },
    }
    const reviewQuote: ReviewQuote = async (quote) => {
      approvedValue = BigInt(quote.deposit) + BigInt(quote.value)
      if (approvedValue > 10n ** 18n)
        throw new Error('Qualification deposit exceeds the 1 test GEN action budget')
      return { action: 'approve' }
    }
    const records: TransactionRecord[] = []
    const persist = (item: TransactionRecord) => {
      records.push(item)
      appendFileSync('.qualification/funded-events.jsonl', JSON.stringify(item) + '\n')
    }
    const reader = await createReadClient('studionet', account.address)
    // Deliberately provision headroom for profiling. This seed is not a measured
    // profile and must not be published as a production suggestion.
    const policy = await reader.getCurrentFeePolicy()
    const seed = {
      leaderTimeunitsAllocation: '100',
      validatorTimeunitsAllocation: '200',
      executionBudgetPerRound: (policy.executionBudgetFloor * 10n).toString(),
      totalMessageFees: '0',
      rotationsPerRound: '0',
    }
    const options = { provider, reviewQuote, feeProfile: seed }
    const source = readFileSync('tests/fixtures/QualificationProbe.py', 'utf8')
    expect((await reader.getContractSchemaForCode(source)).ctor.params).toEqual([])
    const finish = async (initial: TransactionRecord) => {
      let current = initial
      for (
        let attempt = 0;
        attempt < 3 && ['unresolved', 'decided'].includes(current.phase);
        attempt++
      )
        current = await trackTransaction(current, {}, { persist })
      return current
    }
    const deployed = await finish(
      await executeTransaction(
        {
          kind: 'deploy',
          networkId: 'studionet',
          account: account.address,
          code: source,
          contractName: 'QualificationProbe',
          args: [],
        },
        options,
        { persist }
      )
    )
    expect(deployed).toMatchObject({ phase: 'finalized', successful: true })
    expect(isAddress(deployed.contractAddress ?? '')).toBe(true)
    const address = deployed.contractAddress as `0x${string}`
    const updated = await finish(
      await executeTransaction(
        {
          kind: 'write',
          networkId: 'studionet',
          account: account.address,
          address,
          method: 'set_value',
          args: [42n],
        },
        options,
        { persist }
      )
    )
    expect(updated).toMatchObject({ phase: 'finalized', successful: true })
    expect(BigInt(updated.consumedFees ?? '-1')).toBeGreaterThan(0n)
    expect(BigInt(updated.refundedFees ?? '-1')).toBeGreaterThanOrEqual(0n)
    expect(BigInt(updated.consumedFees!) + BigInt(updated.refundedFees!)).toBe(
      BigInt(updated.fees.deposit)
    )
    const storedValue = await reader.readContract({ address, functionName: 'get_value', args: [] })
    expect(storedValue === 42 || storedValue === 42n).toBe(true)
    const failed = await finish(
      await executeTransaction(
        {
          kind: 'write',
          networkId: 'studionet',
          account: account.address,
          address,
          method: 'fail',
          args: [],
        },
        options,
        { persist }
      )
    )
    expect(failed).toMatchObject({
      phase: 'failed',
      successful: false,
      executionResultName: 'FINISHED_WITH_ERROR',
    })
    const resumed = await trackTransaction({ ...updated, phase: 'unresolved' }, {}, { persist })
    expect(resumed).toMatchObject({ hash: updated.hash, successful: true })
    writeFileSync(
      '.qualification/funded-qualification.json',
      JSON.stringify(
        {
          checkedAt: new Date().toISOString(),
          network: 'studionet',
          account: account.address,
          deployed,
          updated,
          failed,
          resumed,
          observations: records.length,
        },
        null,
        2
      )
    )
  }, 900_000)
})
