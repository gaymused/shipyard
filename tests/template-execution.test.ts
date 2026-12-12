import { existsSync, openSync, closeSync, unlinkSync, readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { getSdkChain } from '@/lib/genlayer/chains'
import { createWalletClient, http, isAddress } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { TEMPLATES } from '@/lib/genlayer/templates'
import { TEMPLATE_SOURCE_HASHES } from '@/lib/genlayer/template-sources.generated'
import { parseContract } from '@/lib/genlayer/parser'
import { defaultArgument } from '@/lib/genlayer/arguments'
import { encodeFormInvocation } from '@/lib/genlayer/form-values'
import { createReadClient } from '@/lib/genlayer/client'
import { executeTransaction, trackTransaction } from '@/lib/genlayer/transactions'
import { record } from '@/lib/genlayer/rpc'
import type { TransactionRecord } from '@/lib/genlayer/transaction-store'
import type { WalletProvider } from '@/lib/genlayer/provider'

// Explicit opt-in. Uses the dedicated, previously funded test account only.
// Constructor execution does not certify all method branches, NLP, or security.
describe.runIf(process.env.SHIPYARD_TEMPLATE_EXECUTION === '1')(
  'twenty example constructors on funded Studionet',
  () => {
    it('records exact-source outcomes with a persistent one-test-GEN protocol-deposit ceiling', async () => {
      const selectedNetwork = process.env.SHIPYARD_TEMPLATE_NETWORK ?? 'studionet'
      if (selectedNetwork !== 'studionet' && selectedNetwork !== 'studio-dev')
        throw new Error('Choose a supported hosted qualification environment.')
      const networkId = selectedNetwork
      const chain = getSdkChain(networkId)
      const walletLock = `.qualification/template-wallet-${networkId}.lock`
      const walletDescriptor = openSync(walletLock, 'wx')
      writeFileSync(
        walletDescriptor,
        JSON.stringify({ pid: process.pid, networkId, purpose: 'template constructors' })
      )
      const path =
          networkId === 'studionet'
            ? '.qualification/template-executions.json'
            : '.qualification/template-executions-studio-dev.json',
        lock = `${path}.lock`
      const descriptor = openSync(lock, 'wx')
      const ledger: {
        reservedDepositWei: string
        observations: Array<{
          id: string
          sourceHash: string
          transaction?: TransactionRecord
          broadcastHash?: string
          error?: string
        }>
      } = existsSync(path)
        ? JSON.parse(readFileSync(path, 'utf8'))
        : { reservedDepositWei: '0', observations: [] }
      const save = () => writeFileSync(path, JSON.stringify(ledger, null, 2))
      try {
        const secret = JSON.parse(
          readFileSync('.qualification/studionet-test-account.json', 'utf8')
        )
        const account = privateKeyToAccount(secret.privateKey)
        const wallet = createWalletClient({ account, chain, transport: http() })
        const reader = await createReadClient(networkId, account.address)
        let approved = 0n
        let active: (typeof ledger.observations)[number] | undefined
        const provider: WalletProvider = {
          request: async ({ method, params }) => {
            if (method === 'eth_chainId') return `0x${chain.id.toString(16)}`
            if (method === 'eth_accounts' || method === 'eth_requestAccounts')
              return [account.address]
            if (method !== 'eth_sendTransaction' || !active)
              throw new Error('Unexpected qualification wallet operation.')
            const tx = record(Array.isArray(params) ? params[0] : null)
            if (
              typeof tx.from !== 'string' ||
              tx.from.toLowerCase() !== account.address.toLowerCase() ||
              typeof tx.to !== 'string' ||
              !isAddress(tx.to) ||
              typeof tx.data !== 'string' ||
              !/^0x[0-9a-f]*$/i.test(tx.data)
            )
              throw new Error('Invalid qualification wallet envelope.')
            const value = BigInt(typeof tx.value === 'string' ? tx.value : 0)
            if (value > approved || BigInt(ledger.reservedDepositWei) + value > 10n ** 18n)
              throw new Error(
                'The protocol-deposit qualification budget cannot cover this request.'
              )
            ledger.reservedDepositWei = (BigInt(ledger.reservedDepositWei) + value).toString()
            save()
            const hash = await wallet.sendTransaction({
              to: tx.to,
              data: tx.data as `0x${string}`,
              value,
              ...(typeof tx.gas === 'string' ? { gas: BigInt(tx.gas) } : {})
            })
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
        for (const template of TEMPLATES) {
          const sourceHash = TEMPLATE_SOURCE_HASHES[template.id]
          const prior = ledger.observations.find(
            (item) => item.id === template.id && item.sourceHash === sourceHash
          )
          if (prior?.transaction) {
            if (
              (prior.transaction.phase !== 'finalized' &&
                prior.transaction.phase !== 'failed' &&
                prior.transaction.phase !== 'cancelled') ||
              !prior.transaction.consensusOutcome
            ) {
              prior.transaction = await trackTransaction(
                prior.transaction,
                {},
                {
                  persist: (transaction) => {
                    prior.transaction = transaction
                    save()
                  }
                }
              )
              save()
            }
            continue
          }
          if (prior?.error) continue
          if (prior?.broadcastHash)
            throw new Error('Inspect the retained constructor broadcast before retrying.')
          const entry: {
            id: string
            sourceHash: string
            transaction?: TransactionRecord
            broadcastHash?: string
            error?: string
          } = prior ?? { id: template.id, sourceHash }
          active = entry
          if (!prior) ledger.observations.push(entry)
          save()
          try {
            const outline = parseContract(template.source)
            const schema = await reader.getContractSchemaForCode(template.source)
            const values = Object.fromEntries(
              outline.constructorParams.map((parameter) => [
                parameter.name,
                defaultArgument(parameter)
              ])
            )
            if (template.id === 'escrow') {
              values.seller = `0x${'2'.repeat(40)}`
              values.arbiter = `0x${'3'.repeat(40)}`
            }
            const encoded = encodeFormInvocation(values, schema.ctor)
            entry.transaction = await executeTransaction(
              {
                kind: 'deploy',
                networkId,
                account: account.address,
                code: template.source,
                contractName: outline.className,
                ...encoded
              },
              {
                provider,
                feeProfile: seed,
                reviewQuote: async (quote) => {
                  approved = BigInt(quote.deposit) + BigInt(quote.value)
                  if (approved > 10n ** 18n)
                    throw new Error('A constructor requires more than the qualification ceiling.')
                  return { action: 'approve' }
                }
              },
              {
                persist: (transaction) => {
                  entry.transaction = transaction
                  save()
                }
              }
            )
            save()
          } catch (cause) {
            entry.error =
              cause instanceof Error
                ? cause.message
                    .replace(/0x[0-9a-f]{130,}/gi, '[redacted transaction payload]')
                    .slice(0, 1500)
                : 'Constructor qualification did not complete.'
            save()
          }
        }
        expect(BigInt(ledger.reservedDepositWei)).toBeLessThanOrEqual(10n ** 18n)
        const current = ledger.observations.filter(
          (item) => item.sourceHash === TEMPLATE_SOURCE_HASHES[item.id]
        )
        expect(current).toHaveLength(20)
        expect(
          current.filter(
            (item) => item.transaction?.successful && item.transaction.phase === 'finalized'
          )
        ).toHaveLength(20)
      } finally {
        closeSync(descriptor)
        unlinkSync(lock)
        closeSync(walletDescriptor)
        unlinkSync(walletLock)
      }
    }, 1_200_000)
  }
)
