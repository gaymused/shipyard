import { closeSync, existsSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { chains } from 'genlayer-js'
import { createWalletClient, http, isAddress } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { checkedHash, createReadClient } from '@/lib/genlayer/client'
import {
  executeTransaction,
  trackTransaction,
  type TransactionIntent
} from '@/lib/genlayer/transactions'
import { record, rpcRequest } from '@/lib/genlayer/rpc'
import { NETWORKS } from '@/lib/genlayer/networks'
import type { WalletProvider } from '@/lib/genlayer/provider'
import type { TransactionRecord } from '@/lib/genlayer/transaction-store'

type Step = { transaction?: TransactionRecord; broadcastHash?: string; checked?: boolean }
type Ledger = {
  sourceHash: string
  reservedWei: string
  reservations: Array<{ value: string; hash?: string }>
  steps: Record<string, Step>
  children: Record<string, unknown[]>
}

describe.runIf(process.env.SHIPYARD_MESSAGE_FEES === '1')(
  'actual message-producing execution',
  () => {
    it('separately finalizes children, checks idempotency, and retains message fee receipts', async () => {
      const path = '.qualification/message-fees-v2.json',
        lock = path + '.lock'
      const descriptor = openSync(lock, 'wx')
      try {
        const source = readFileSync('tests/fixtures/MessageFeeProbe.py', 'utf8')
        const sourceHash = createHash('sha256').update(source).digest('hex')
        const ledger: Ledger = existsSync(path)
          ? JSON.parse(readFileSync(path, 'utf8'))
          : {
              sourceHash,
              reservedWei: '0',
              reservations: [],
              steps: {},
              children: {}
            }
        expect(ledger.sourceHash).toBe(sourceHash)
        expect(ledger.reservations.reduce((sum, item) => sum + BigInt(item.value), 0n)).toBe(
          BigInt(ledger.reservedWei)
        )
        const save = () => writeFileSync(path, JSON.stringify(ledger, null, 2))
        const ceiling = 25n * 10n ** 16n
        const account = privateKeyToAccount(
          JSON.parse(readFileSync('.qualification/studionet-arbiter-account.json', 'utf8'))
            .privateKey
        )
        const wallet = createWalletClient({ account, chain: chains.studionet, transport: http() })
        const reader = await createReadClient('studionet', account.address)
        let active: Step | undefined,
          approved = 0n
        const provider: WalletProvider = {
          request: async ({ method, params }) => {
            if (method === 'eth_chainId') return '0xf22f'
            if (method === 'eth_accounts' || method === 'eth_requestAccounts')
              return [account.address]
            if (method !== 'eth_sendTransaction' || !active)
              throw new Error('Unsupported message qualification wallet request.')
            const tx = record(Array.isArray(params) ? params[0] : null)
            if (
              typeof tx.from !== 'string' ||
              tx.from.toLowerCase() !== account.address.toLowerCase() ||
              typeof tx.to !== 'string' ||
              !isAddress(tx.to) ||
              typeof tx.data !== 'string' ||
              !/^0x[0-9a-f]*$/i.test(tx.data)
            )
              throw new Error('Invalid message qualification envelope.')
            const value = BigInt(typeof tx.value === 'string' ? tx.value : 0)
            if (value > approved || BigInt(ledger.reservedWei) + value > ceiling)
              throw new Error('The message qualification deposit ceiling would be exceeded.')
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
            active.broadcastHash = hash
            reservation.hash = hash
            save()
            return hash
          }
        }
        const policy = await reader.getCurrentFeePolicy()
        const seed = {
          leaderTimeunitsAllocation: '100',
          validatorTimeunitsAllocation: '200',
          executionBudgetPerRound: (policy.executionBudgetFloor * 10n).toString(),
          totalMessageFees: (10n ** 16n).toString(),
          rotationsPerRound: '0'
        }
        async function submit(name: string, intent: TransactionIntent) {
          active = ledger.steps[name] ??= {}
          if (!active.transaction) {
            if (active.broadcastHash)
              throw new Error('Inspect the retained broadcast before retrying.')
            await executeTransaction(
              intent,
              {
                provider,
                feeProfile: seed,
                reviewQuote: async (quote) => {
                  if (quote.value !== '0')
                    throw new Error('This qualification excludes value transfers.')
                  approved = BigInt(quote.deposit)
                  if (BigInt(ledger.reservedWei) + approved > ceiling)
                    throw new Error('The message deposit ceiling cannot cover the reviewed action.')
                  return { action: 'approve' }
                }
              },
              {
                persist: (tx) => {
                  active!.transaction = tx
                  save()
                }
              }
            )
          }
          for (
            let attempt = 0;
            attempt < 4 &&
            !['finalized', 'failed', 'cancelled'].includes(active.transaction!.phase);
            attempt++
          ) {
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
          }
          return active.transaction!
        }
        const deployed = await submit('deployment', {
          kind: 'deploy',
          networkId: 'studionet',
          account: account.address,
          code: source,
          contractName: 'MessageFeeProbe',
          args: []
        })
        expect(deployed.phase).toBe('finalized')
        expect(deployed.successful).toBe(true)
        const address = deployed.contractAddress as `0x${string}`
        for (const name of ['first-delivery', 'duplicate-delivery']) {
          if (ledger.steps[name]?.checked) continue
          const parent = await submit(name, {
            kind: 'write',
            networkId: 'studionet',
            account: account.address,
            address,
            method: 'enqueue',
            args: ['qualification-message-1']
          })
          expect(parent.phase).toBe('finalized')
          expect(parent.successful).toBe(true)
          const ids = await reader.getTriggeredTransactionIds({ hash: checkedHash(parent.hash) })
          expect(ids).toHaveLength(1)
          const children = []
          for (const hash of ids) {
            const child = await reader.waitForTransactionReceipt({
              hash,
              waitUntil: 'finalized',
              fullTransaction: true
            })
            expect(child.lifecycle).toMatchObject({ state: 'finalized', outcome: 'accepted' })
            const receipt = record(
              await rpcRequest(NETWORKS.studionet.rpcUrl, 'eth_getTransactionByHash', [hash])
            )
            expect(receipt.status).toBe('FINALIZED')
            expect(receipt.txExecutionResultName).toBe('FINISHED_WITH_RETURN')
            children.push(receipt)
          }
          expect(
            String(await reader.readContract({ address, functionName: 'get_count', args: [] }))
          ).toBe('1')
          const receipt = record(
            await rpcRequest(NETWORKS.studionet.rpcUrl, 'eth_getTransactionByHash', [parent.hash])
          )
          const fees = record(receipt.fees),
            consumed = record(fees.consumed)
          expect(BigInt(String(consumed.messageFeesConsumed))).toBeGreaterThan(0n)
          ledger.children[name] = [{ parent: parent.hash, receipt }, ...children]
          ledger.steps[name].checked = true
          save()
        }
        expect(BigInt(ledger.reservedWei)).toBeLessThanOrEqual(ceiling)
      } finally {
        closeSync(descriptor)
        unlinkSync(lock)
      }
    }, 900_000)
  }
)
