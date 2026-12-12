import { closeSync, existsSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { chains } from 'genlayer-js'
import { createWalletClient, http, isAddress, keccak256, toHex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { createReadClient } from '@/lib/genlayer/client'
import { deployContractPackage } from '@/lib/genlayer/deploy-package'
import { executeTransaction, trackTransaction } from '@/lib/genlayer/transactions'
import type { TransactionRecord } from '@/lib/genlayer/transaction-store'
import type { WalletProvider } from '@/lib/genlayer/provider'
import { record } from '@/lib/genlayer/rpc'

type Observation = { transaction?: TransactionRecord; broadcastHash?: string; checked?: boolean }
type Ledger = {
  version: 1
  sourceHash: string
  reservedDepositWei: string
  reservations: { amountWei: string; broadcastHash?: string }[]
  deployment: Observation
  write: Observation
}

describe.runIf(process.env.SHIPYARD_PACKAGE_EXECUTION === '1')('actual package execution', () => {
  it('deploys unchanged ZIP bytes and binds later write fees to the same on-chain archive', async () => {
    const path = '.qualification/package-execution.json',
      lock = path + '.lock'
    const descriptor = openSync(lock, 'wx')
    try {
      const bytes = new Uint8Array(readFileSync('tests/fixtures/package-probe.zip'))
      const sourceHash = keccak256(toHex(bytes))
      const ledger: Ledger = existsSync(path)
        ? JSON.parse(readFileSync(path, 'utf8'))
        : {
            version: 1,
            sourceHash,
            reservedDepositWei: '0',
            reservations: [],
            deployment: {},
            write: {}
          }
      const save = () => writeFileSync(path, JSON.stringify(ledger, null, 2))
      const ceiling = 10n ** 17n // Dedicated faucet account only; 0.1 test GEN, no value transfer.
      expect(ledger.version).toBe(1)
      expect(ledger.sourceHash).toBe(sourceHash)
      expect(ledger.reservations.reduce((sum, item) => sum + BigInt(item.amountWei), 0n)).toBe(
        BigInt(ledger.reservedDepositWei)
      )
      expect(BigInt(ledger.reservedDepositWei)).toBeLessThanOrEqual(ceiling)
      const account = privateKeyToAccount(
        JSON.parse(readFileSync('.qualification/studionet-test-account.json', 'utf8')).privateKey
      )
      const wallet = createWalletClient({ account, chain: chains.studionet, transport: http() })
      const reader = await createReadClient('studionet', account.address)
      let active: Observation | undefined,
        approved = 0n
      const provider: WalletProvider = {
        request: async ({ method, params }) => {
          if (method === 'eth_chainId') return '0xf22f'
          if (method === 'eth_accounts' || method === 'eth_requestAccounts')
            return [account.address]
          if (method !== 'eth_sendTransaction' || !active)
            throw new Error('Unexpected package qualification wallet operation.')
          const tx = record(Array.isArray(params) ? params[0] : null)
          if (
            typeof tx.from !== 'string' ||
            tx.from.toLowerCase() !== account.address.toLowerCase() ||
            typeof tx.to !== 'string' ||
            !isAddress(tx.to) ||
            typeof tx.data !== 'string' ||
            !/^0x[0-9a-f]*$/i.test(tx.data)
          )
            throw new Error('Invalid qualification envelope.')
          const value = BigInt(typeof tx.value === 'string' ? tx.value : 0)
          if (value > approved || BigInt(ledger.reservedDepositWei) + value > ceiling)
            throw new Error('The package qualification deposit ceiling would be exceeded.')
          const reservation: Ledger['reservations'][number] = { amountWei: value.toString() }
          ledger.reservations.push(reservation)
          ledger.reservedDepositWei = (BigInt(ledger.reservedDepositWei) + value).toString()
          save()
          const hash = await wallet.sendTransaction({
            to: tx.to,
            data: tx.data as `0x${string}`,
            value,
            ...(typeof tx.gas === 'string' ? { gas: BigInt(tx.gas) } : {})
          })
          active.broadcastHash = hash
          reservation.broadcastHash = hash
          save()
          return hash
        }
      }
      const policy = await reader.getCurrentFeePolicy()
      const options = {
        provider,
        feeProfile: {
          leaderTimeunitsAllocation: '100',
          validatorTimeunitsAllocation: '200',
          executionBudgetPerRound: (policy.executionBudgetFloor * 10n).toString(),
          totalMessageFees: '0',
          rotationsPerRound: '0'
        },
        reviewQuote: async (quote: import('@/lib/genlayer/transactions').FeeQuote) => {
          expect(quote.sourceHash).toBe(sourceHash)
          expect(quote.value).toBe('0')
          approved = BigInt(quote.deposit)
          expect(approved + BigInt(ledger.reservedDepositWei)).toBeLessThanOrEqual(ceiling)
          return { action: 'approve' as const }
        }
      }
      const persist = (entry: Observation) => (tx: TransactionRecord) => {
        entry.transaction = tx
        save()
      }
      const settle = async (entry: Observation) => {
        for (
          let attempt = 0;
          entry.transaction &&
          !['finalized', 'failed', 'cancelled'].includes(entry.transaction.phase) &&
          attempt < 3;
          attempt++
        ) {
          if (attempt) await new Promise((resolve) => setTimeout(resolve, 3000))
          entry.transaction = await trackTransaction(
            entry.transaction,
            {},
            { persist: persist(entry) }
          )
        }
        expect(entry.transaction?.phase).toBe('finalized')
        expect(entry.transaction?.successful).toBe(true)
      }
      active = ledger.deployment
      if (!active.transaction) {
        if (active.broadcastHash)
          throw new Error('Recover the retained package deployment before resubmitting.')
        active.transaction = await deployContractPackage(
          bytes,
          { prefix: 'Shipyard' },
          'studionet',
          account.address,
          { ...options, onUpdate: persist(active) }
        )
        save()
      }
      await settle(active)
      const address = active.transaction!.contractAddress! as `0x${string}`
      expect(await reader.getContractCodeBytes(address)).toEqual(bytes)
      if (!ledger.write.transaction)
        expect(await reader.readContract({ address, functionName: 'get_value', args: [] })).toBe(
          'Shipyard from a multi-file package'
        )
      ledger.deployment.checked = true
      save()
      active = ledger.write
      if (!active.transaction) {
        if (active.broadcastHash)
          throw new Error('Recover the retained package write before resubmitting.')
        active.transaction = await executeTransaction(
          {
            kind: 'write',
            networkId: 'studionet',
            account: account.address,
            address,
            method: 'set_prefix',
            args: ['Updated']
          },
          options,
          { persist: persist(active) }
        )
        save()
      }
      await settle(active)
      expect(await reader.getContractCodeBytes(address)).toEqual(bytes)
      expect(await reader.readContract({ address, functionName: 'get_value', args: [] })).toBe(
        'Updated from a multi-file package'
      )
      ledger.write.checked = true
      save()
    } finally {
      closeSync(descriptor)
      unlinkSync(lock)
    }
  }, 1_200_000)
})
