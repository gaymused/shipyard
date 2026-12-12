import { closeSync, existsSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { chains } from 'genlayer-js'
import { createWalletClient, http, isAddress } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { createReadClient } from '@/lib/genlayer/client'
import { executeTransaction, trackTransaction } from '@/lib/genlayer/transactions'
import { recoveryCapabilities, recoverTransaction } from '@/lib/genlayer/recovery'
import { record, rpcRequest } from '@/lib/genlayer/rpc'
import { NETWORKS } from '@/lib/genlayer/networks'
import { settledFeeAmounts } from '@/lib/genlayer/fees'
import type { WalletProvider } from '@/lib/genlayer/provider'
import type { TransactionRecord } from '@/lib/genlayer/transaction-store'

type Action = 'cancel' | 'top-up' | 'appeal'
type Case = {
  transaction?: TransactionRecord
  broadcastHash?: string
  capability?: boolean
  checked?: boolean
  error?: string
}
type Ledger = {
  reservedWei: string
  reservations: Array<{ value: string; hash?: string }>
  cases: Record<string, Case>
}

describe.runIf(process.env.SHIPYARD_RECOVERY_ACTIONS === '1')('actual recovery actions', () => {
  it('only requests currently permitted recovery for transactions from the isolated test account', async () => {
    const path = '.qualification/recovery-actions.json',
      lock = path + '.lock'
    const descriptor = openSync(lock, 'wx')
    try {
      const ledger: Ledger = existsSync(path)
        ? JSON.parse(readFileSync(path, 'utf8'))
        : { reservedWei: '0', reservations: [], cases: {} }
      const save = () =>
        writeFileSync(
          path,
          JSON.stringify(
            ledger,
            (_, value) => (typeof value === 'bigint' ? value.toString() : value),
            2
          )
        )
      expect(ledger.reservations.reduce((sum, item) => sum + BigInt(item.value), 0n)).toBe(
        BigInt(ledger.reservedWei)
      )
      const ceiling = 25n * 10n ** 16n
      const account = privateKeyToAccount(
        JSON.parse(readFileSync('.qualification/studionet-arbiter-account.json', 'utf8')).privateKey
      )
      const wallet = createWalletClient({ account, chain: chains.studionet, transport: http() })
      const reader = await createReadClient('studionet', account.address)
      const source = readFileSync('contracts/examples/content-oracle.py', 'utf8')
      let active: Case | undefined,
        approved = 0n
      const provider: WalletProvider = {
        request: async ({ method, params }) => {
          if (method === 'eth_chainId') return '0xf22f'
          if (method === 'eth_accounts' || method === 'eth_requestAccounts')
            return [account.address]
          if (method === 'personal_sign') {
            if (
              !Array.isArray(params) ||
              typeof params[0] !== 'string' ||
              params[1]?.toLowerCase() !== account.address.toLowerCase()
            )
              throw new Error('Unexpected cancellation signing request.')
            return account.signMessage({ message: { raw: params[0] as `0x${string}` } })
          }
          if (method !== 'eth_sendTransaction' || !active)
            throw new Error('Unsupported recovery qualification wallet request.')
          const tx = record(Array.isArray(params) ? params[0] : null)
          if (
            typeof tx.from !== 'string' ||
            tx.from.toLowerCase() !== account.address.toLowerCase() ||
            typeof tx.to !== 'string' ||
            !isAddress(tx.to) ||
            typeof tx.data !== 'string' ||
            !/^0x[0-9a-f]*$/i.test(tx.data)
          )
            throw new Error('Invalid recovery qualification envelope.')
          const value = BigInt(typeof tx.value === 'string' ? tx.value : 0)
          if (value > approved || BigInt(ledger.reservedWei) + value > ceiling)
            throw new Error('The recovery qualification ceiling would be exceeded.')
          const reservation: Ledger['reservations'][number] = { value: value.toString() }
          ledger.reservations.push(reservation)
          ledger.reservedWei = (BigInt(ledger.reservedWei) + value).toString()
          save()
          const hash = await wallet.sendTransaction({
            to: tx.to,
            data: tx.data as `0x${string}`,
            value,
            ...(typeof tx.gas === 'string' ? { gas: BigInt(tx.gas) } : {})
          })
          reservation.hash = hash
          active.broadcastHash = hash
          save()
          return hash
        }
      }
      const policy = await reader.getCurrentFeePolicy()
      const seed = {
        leaderTimeunitsAllocation: '100',
        validatorTimeunitsAllocation: '200',
        executionBudgetPerRound: (policy.executionBudgetFloor * 10n).toString(),
        totalMessageFees: '0',
        rotationsPerRound: '0'
      }
      const reviewQuote = async (quote: { value: string; deposit: string }) => {
        if (quote.value !== '0')
          throw new Error('The recovery qualification excludes value transfers.')
        approved = BigInt(quote.deposit)
        if (BigInt(ledger.reservedWei) + approved > ceiling)
          throw new Error('The recovery ceiling cannot cover the reviewed action.')
        return { action: 'approve' as const }
      }
      active = ledger.cases.deployment ??= {}
      if (!active.transaction) {
        if (active.broadcastHash)
          throw new Error('Inspect the retained deployment hash before retrying.')
        await executeTransaction(
          {
            kind: 'deploy',
            networkId: 'studionet',
            account: account.address,
            code: source,
            contractName: 'ContentOracle',
            args: []
          },
          { provider, feeProfile: seed, reviewQuote },
          {
            persist: (tx) => {
              active!.transaction = tx
              save()
            }
          }
        )
      }
      if (active.transaction?.phase !== 'finalized')
        active.transaction = await trackTransaction(
          active.transaction!,
          {},
          {
            persist: (tx) => {
              active!.transaction = tx
              save()
            }
          }
        )
      expect(active.transaction?.successful).toBe(true)
      const address = active.transaction!.contractAddress!
      const caseNames =
        process.env.SHIPYARD_TOPUP_DELTA === '1'
          ? ['top-up-slow-delta-blocker', 'top-up-slow-delta-queued', 'appeal', 'cancel-queued']
          : process.env.SHIPYARD_TOPUP_DELAYED === '1'
            ? ['top-up-slow-blocker', 'top-up-slow-queued', 'appeal', 'cancel-queued']
            : process.env.SHIPYARD_TOPUP_QUEUED === '1'
              ? ['top-up-blocker', 'top-up-queued', 'appeal', 'cancel-queued']
              : process.env.SHIPYARD_CANCEL_QUEUED === '1'
                ? ['top-up', 'appeal', 'cancel-blocker', 'cancel-queued']
                : ['top-up', 'appeal', 'cancel']
      for (const caseName of caseNames) {
        const action: Action = caseName.startsWith('cancel')
          ? 'cancel'
          : caseName.startsWith('top-up')
            ? 'top-up'
            : 'appeal'
        active = ledger.cases[caseName] ??= {}
        if (active.checked || active.error) continue
        try {
          if (!active.transaction) {
            if (active.broadcastHash)
              throw new Error('Inspect the retained submission before retrying.')
            const pause = new AbortController()
            try {
              await executeTransaction(
                {
                  kind: 'write',
                  networkId: 'studionet',
                  account: account.address,
                  address,
                  method: 'fetch_and_answer',
                  args: [
                    caseName.includes('-slow-')
                      ? 'https://httpbin.org/delay/10'
                      : 'https://www.iana.org/help/example-domains',
                    caseName.includes('-slow-')
                      ? 'Does this response contain a url field? Answer only from the retrieved response.'
                      : 'What are these domains reserved for?'
                  ]
                },
                { provider, feeProfile: seed, reviewQuote, signal: pause.signal },
                {
                  persist: (tx) => {
                    active!.transaction = tx
                    save()
                    if (tx.hash) pause.abort()
                  }
                }
              )
            } catch (error) {
              if (!ledger.cases[caseName].transaction?.hash) throw error
            }
          }
          if (caseName.endsWith('-blocker')) {
            active.checked = true
            save()
            continue
          }
          if (action === 'appeal') {
            for (let attempt = 0; attempt < 15; attempt++) {
              const current = await reader.getTransaction({
                hash: active.transaction!.hash as Parameters<
                  typeof reader.getTransaction
                >[0]['hash']
              })
              if (
                current.lifecycle?.state === 'decided' ||
                current.lifecycle?.state === 'finalized'
              )
                break
              await new Promise((resolve) => setTimeout(resolve, 1000))
            }
          }
          const available = await recoveryCapabilities(active.transaction!)
          active.capability =
            action === 'cancel'
              ? available.cancel
              : action === 'top-up'
                ? Boolean(available.topUp)
                : available.appealCharge !== undefined
          save()
          if (!active.capability)
            throw new Error(
              `The live runtime did not permit ${action} for this retained transaction.`
            )
          active.transaction = await recoverTransaction(
            active.transaction!,
            action,
            provider,
            reviewQuote
          )
          save()
          if (action === 'cancel') expect(active.transaction.phase).toBe('cancelled')
          else
            expect(
              active.transaction.recoveryHashes?.some(
                (item) => item.action === action && item.status === 'confirmed'
              )
            ).toBe(true)
          active.checked = true
          save()
        } catch (error) {
          active.error =
            error instanceof Error ? error.message.slice(0, 1500) : 'Recovery did not complete.'
          save()
        }
      }
      expect(
        [
          process.env.SHIPYARD_TOPUP_DELTA === '1'
            ? 'top-up-slow-delta-queued'
            : process.env.SHIPYARD_TOPUP_DELAYED === '1'
              ? 'top-up-slow-queued'
              : process.env.SHIPYARD_TOPUP_QUEUED === '1'
                ? 'top-up-queued'
                : 'top-up',
          'appeal',
          process.env.SHIPYARD_CANCEL_QUEUED === '1' ||
          process.env.SHIPYARD_TOPUP_QUEUED === '1' ||
          process.env.SHIPYARD_TOPUP_DELAYED === '1' ||
          process.env.SHIPYARD_TOPUP_DELTA === '1'
            ? 'cancel-queued'
            : 'cancel'
        ].filter((action) => ledger.cases[action]?.checked)
      ).toHaveLength(3)
      for (const action of [
        process.env.SHIPYARD_TOPUP_DELTA === '1'
          ? 'top-up-slow-delta-queued'
          : process.env.SHIPYARD_TOPUP_DELAYED === '1'
            ? 'top-up-slow-queued'
            : process.env.SHIPYARD_TOPUP_QUEUED === '1'
              ? 'top-up-queued'
              : 'top-up',
        'appeal'
      ]) {
        const item = ledger.cases[action].transaction!
        if (action === 'appeal') {
          expect(item.phase).toBe('finalized')
          expect(item.consensusOutcome).toBe('accepted')
        } else {
          // A budget contribution can settle while the original oracle reaches
          // an undetermined outcome. Prove the contribution, not oracle success.
          expect(['finalized', 'failed']).toContain(item.phase)
          const parent = record(
            await rpcRequest(NETWORKS.studionet.rpcUrl, 'eth_getTransactionByHash', [item.hash])
          )
          expect(parent.status).toBe('FINALIZED')
          const additional = (item.recoveryHashes ?? []).reduce((sum, recovery) => {
            const reserved = ledger.reservations.find((entry) => entry.hash === recovery.hash)
            if (!reserved) throw new Error('Missing retained recovery reservation.')
            return sum + BigInt(reserved.value)
          }, 0n)
          expect(additional).toBeGreaterThan(0n)
          expect(BigInt(String(record(parent.fees).deposit))).toBe(
            BigInt(item.fees.deposit) + additional
          )
          const settled = settledFeeAmounts(parent.data)
          expect(settled.consumedFees).toBeDefined()
          expect(settled.refundedFees).toBeDefined()
          expect(BigInt(settled.consumedFees!) + BigInt(settled.refundedFees!)).toBe(
            BigInt(String(record(parent.fees).deposit))
          )
        }
        for (const recovery of item.recoveryHashes ?? []) {
          const receipt = record(
            await rpcRequest(NETWORKS.studionet.rpcUrl, 'eth_getTransactionReceipt', [
              recovery.hash
            ])
          )
          expect(receipt.status).toBe('0x1')
        }
      }
    } finally {
      closeSync(descriptor)
      unlinkSync(lock)
    }
  }, 900_000)
})
