import {
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { dollarsToUnits, unitsToDollars } from '../lib/ai/generation'

type Call = {
  id: number
  label: string
  reservedUsd: string
  reportedCostUsd: string | null
  status: 'reserved' | 'completed' | 'failed'
  reservedAt: string
}
type Ledger = { limitUsd: string; reservedUsd: string; reportedCostUsd: string; calls: Call[] }

// This ledger is for an explicitly authorized evaluation, never production quota.
// Reservations survive failures and restarts. Unknown provider charges are not refunded.
export function openEvaluationBudget(path: string, authorizedLimitUsd: string) {
  const lock = `${path}.lock`
  const descriptor = openSync(lock, 'wx')
  let closed = false
  const save = (ledger: Ledger) => {
    writeFileSync(`${path}.tmp`, `${JSON.stringify(ledger, null, 2)}\n`, { mode: 0o600 })
    // Windows scanners may briefly hold the destination open. Preserve the
    // atomic replacement and exclusive evaluator lock while retrying only
    // transient access errors; never delete or truncate the retained ledger.
    for (let attempt = 0; ; attempt++) {
      try {
        renameSync(`${path}.tmp`, path)
        break
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code
        if (!['EPERM', 'EACCES', 'EBUSY'].includes(code ?? '') || attempt >= 5) throw error
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 * (attempt + 1))
      }
    }
  }
  try {
    const ledger: Ledger = existsSync(path)
      ? JSON.parse(readFileSync(path, 'utf8'))
      : { limitUsd: authorizedLimitUsd, reservedUsd: '0', reportedCostUsd: '0', calls: [] }
    const limit = dollarsToUnits(authorizedLimitUsd)
    if (dollarsToUnits(ledger.limitUsd) !== limit || !Array.isArray(ledger.calls))
      throw new Error('Evaluation budget authorization does not match its ledger.')
    const reserved = ledger.calls.reduce((sum, call) => sum + dollarsToUnits(call.reservedUsd), 0n)
    const reported = ledger.calls.reduce(
      (sum, call) => sum + dollarsToUnits(call.reportedCostUsd ?? '0'),
      0n
    )
    if (
      reserved !== dollarsToUnits(ledger.reservedUsd) ||
      reported !== dollarsToUnits(ledger.reportedCostUsd) ||
      reserved > limit
    )
      throw new Error('Evaluation budget ledger is inconsistent.')
    save(ledger)
    return {
      reserve(label: string, units: bigint) {
        if (closed || units < 0n || dollarsToUnits(ledger.reservedUsd) + units > limit)
          throw new Error('The authorized evaluation budget cannot cover another request.')
        const call: Call = {
          id: ledger.calls.length + 1,
          label,
          reservedUsd: unitsToDollars(units),
          reportedCostUsd: null,
          status: 'reserved',
          reservedAt: new Date().toISOString()
        }
        ledger.calls.push(call)
        ledger.reservedUsd = unitsToDollars(dollarsToUnits(ledger.reservedUsd) + units)
        save(ledger)
        return call.id
      },
      finish(id: number, cost: number | null, status: 'completed' | 'failed') {
        const call = ledger.calls.find((item) => item.id === id)
        if (closed || !call || call.status !== 'reserved')
          throw new Error('The evaluation request has no outstanding reservation.')
        if (cost !== null) {
          if (!Number.isFinite(cost) || cost < 0)
            throw new Error('The provider reported an unsupported cost.')
          call.reportedCostUsd = unitsToDollars(dollarsToUnits(cost.toFixed(12)))
          ledger.reportedCostUsd = unitsToDollars(
            dollarsToUnits(ledger.reportedCostUsd) + dollarsToUnits(call.reportedCostUsd)
          )
        }
        call.status = status
        save(ledger)
        if (
          call.reportedCostUsd &&
          dollarsToUnits(call.reportedCostUsd) > dollarsToUnits(call.reservedUsd)
        )
          throw new Error(
            'The provider reported a cost above the reserved maximum. Stop evaluation.'
          )
      },
      snapshot: () => structuredClone(ledger),
      close() {
        if (!closed) {
          closed = true
          closeSync(descriptor)
          unlinkSync(lock)
        }
      }
    }
  } catch (error) {
    closeSync(descriptor)
    unlinkSync(lock)
    throw error
  }
}
