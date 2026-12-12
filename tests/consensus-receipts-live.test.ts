import { closeSync, existsSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { checkedHash, createReadClient } from '@/lib/genlayer/client'
import { consensusOutcome, hasAcceptedExecution } from '@/lib/genlayer/execution'
import { normalizeTransaction } from '@/lib/genlayer/transactions'
import type { TransactionRecord } from '@/lib/genlayer/transaction-store'
import type { NetworkId } from '@/types'

type Entry = { transaction?: TransactionRecord; checked?: boolean }
type Target = { network: NetworkId; hash: `0x${string}`; database: boolean; entries: Entry[] }

describe.runIf(process.env.SHIPYARD_CONSENSUS_AUDIT === '1')(
  'actual consensus receipt audit',
  () => {
    it('rechecks stored successful claims and qualification receipts without signing or changing the hosted database', async () => {
      const paths = [
        '.qualification/template-executions.json',
        '.qualification/template-methods.json',
        '.qualification/package-execution.json'
      ]
      const locks: Array<{ path: string; descriptor: number }> = []
      try {
        const files = paths.filter(existsSync).map((path) => {
          const lock = path + '.lock'
          const descriptor = openSync(lock, 'wx')
          locks.push({ path: lock, descriptor })
          return { path, value: JSON.parse(readFileSync(path, 'utf8')) }
        })
        const targets = new Map<string, Target>()
        const add = (network: NetworkId, hash: `0x${string}`, database: boolean, entry?: Entry) => {
          const key = network + ':' + hash.toLowerCase()
          const target = targets.get(key) ?? { network, hash, database: false, entries: [] }
          target.database ||= database
          if (entry) target.entries.push(entry)
          targets.set(key, target)
        }
        const database = JSON.parse(
          readFileSync('.qualification/consensus-receipt-input.json', 'utf8')
        )
        for (const row of database) add(row.network, row.tx_id, true)
        for (const file of files) {
          const value = file.value
          const entries: Entry[] = value.observations ?? [
            ...Object.values(value.deployments ?? {}),
            ...Object.values(value.cases ?? {}),
            ...(value.deployment ? [value.deployment, value.write] : [])
          ]
          for (const entry of entries)
            if (entry?.transaction)
              add(entry.transaction.networkId, entry.transaction.hash, false, entry)
        }
        const observations: Array<Record<string, unknown>> = []
        const contradictions: Array<Record<string, unknown>> = []
        const unavailable: Array<Record<string, unknown>> = []
        const report = (complete: boolean) =>
          writeFileSync(
            '.qualification/consensus-receipt-audit.json',
            JSON.stringify(
              {
                complete,
                checkedAt: new Date().toISOString(),
                scope:
                  'Public receipt reads; hosted database unchanged; qualification outcomes corrected from current evidence; deposit reservations retained',
                targets: targets.size,
                databaseReferences: database.length,
                observations,
                contradictions,
                unavailable
              },
              null,
              2
            )
          )
        report(false)
        const readers = new Map<NetworkId, Awaited<ReturnType<typeof createReadClient>>>()
        for (const target of targets.values()) {
          if (!['studionet', 'studio-dev'].includes(target.network))
            throw new Error('The audit requires a separately qualified endpoint for this network.')
          try {
            if (!readers.has(target.network))
              readers.set(target.network, await createReadClient(target.network))
          const tx = await readers.get(target.network)!.getTransaction({ hash: checkedHash(target.hash) })
            if (tx.hash?.toLowerCase() !== target.hash.toLowerCase())
              throw new Error('Receipt identity mismatch')
            const outcome = consensusOutcome(tx)
            const accepted = hasAcceptedExecution(tx)
            observations.push({
              network: target.network,
              hash: target.hash,
              status: tx.statusName ?? tx.status,
              execution: tx.txExecutionResultName,
              outcome,
              accepted,
              database: target.database
            })
            if (target.database && !accepted)
              contradictions.push({
                network: target.network,
                hash: target.hash,
                outcome,
                status: tx.statusName ?? tx.status,
                execution: tx.txExecutionResultName
              })
            for (const entry of target.entries) {
              const previous = entry.transaction!
              entry.transaction = normalizeTransaction(previous, tx)
              if (previous.successful && !entry.transaction.successful) entry.checked = false
            }
            for (const file of files) writeFileSync(file.path, JSON.stringify(file.value, null, 2))
          } catch (cause) {
            unavailable.push({
              network: target.network,
              hash: target.hash,
              errorType: cause instanceof Error ? cause.name : 'unknown'
            })
          }
          report(false)
          await new Promise((resolve) => setTimeout(resolve, 1000))
        }
        report(true)
        expect(unavailable).toEqual([])
        expect(contradictions).toEqual([])
      } finally {
        for (const lock of locks) {
          closeSync(lock.descriptor)
          unlinkSync(lock.path)
        }
      }
    }, 3_600_000)
  }
)
