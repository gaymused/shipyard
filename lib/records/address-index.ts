import 'server-only'
import { checkedAddress } from '@/lib/genlayer/client'
import { readEnvironmentIdentity } from '@/lib/genlayer/environment'
import { NETWORKS } from '@/lib/genlayer/networks'
import { rpcRequest, record } from '@/lib/genlayer/rpc'
import { getSupabaseAdmin } from '@/lib/supabase/server'
import { inspectWrite } from './write-evidence'
import { inspectDeployment } from './evidence'
import { storeConfirmedDeployment } from './store'

export function addressHistoryHashes(value: unknown, address: string): string[] {
  if (!Array.isArray(value)) throw new Error('unsupported-history')
  if (value.length > 2000) throw new Error('response-limit')
  const hashes = new Set<string>()
  for (const entry of value) {
    const item = record(entry)
    if (
      typeof item.hash !== 'string' ||
      !/^0x[0-9a-f]{64}$/i.test(item.hash) ||
      ![item.from_address, item.to_address].some(
        (value) => typeof value === 'string' && value.toLowerCase() === address.toLowerCase()
      )
    )
      throw new Error('unsupported-history')
    hashes.add(item.hash.toLowerCase())
  }
  return [...hashes].sort()
}

type Job = {
  environment_id: string
  address: string
  network: 'studionet' | 'studio-dev'
  cursor: number
  hashes: string[] | null
  lease_token: string
}
/** One leased address and at most two independent transaction inspections per call. */
export async function runAddressIndexBatch() {
  const db = getSupabaseAdmin()
  const seeded = await db.rpc('seed_address_index_jobs')
  if (seeded.error) throw new Error('Index targets unavailable')
  const claimed = await db.rpc('claim_address_index_job')
  if (claimed.error) throw new Error('Index work unavailable')
  if (!claimed.data) return { claimed: false, processed: 0 }
  const job = claimed.data as Job
  let cursor = job.cursor,
    processed = 0
  const checkpoint = async (outcome: string, hashes: string[] | null = null) => {
    const result = await db.rpc('checkpoint_address_index_job', {
      p_environment: job.environment_id,
      p_address: job.address,
      p_token: job.lease_token,
      p_expected_cursor: cursor,
      p_hashes: hashes,
      p_outcome: outcome
    })
    if (result.error || result.data !== true)
      throw new Error('Index lease expired or checkpoint unavailable')
  }
  try {
    if (!['studionet', 'studio-dev'].includes(job.network)) throw new Error('unsupported-history')
    const exactEnvironment = async () => {
      if ((await readEnvironmentIdentity(job.network)) !== job.environment_id)
        throw new Error('environment-changed')
    }
    await exactEnvironment()
    let hashes = job.hashes
    if (!hashes) {
      const history = await rpcRequest(
        NETWORKS[job.network].rpcUrl,
        'sim_getTransactionsForAddress',
        [checkedAddress(job.address)]
      )
      hashes = addressHistoryHashes(history, job.address)
      await exactEnvironment()
      await checkpoint('snapshot', hashes)
    }
    for (const hash of hashes.slice(cursor, cursor + 2)) {
      await exactEnvironment()
      const write = await inspectWrite(job.network, hash)
      let outcome: 'observed' | 'excluded' = 'excluded'
      if (write.status === 'observed') {
        if (write.environment.identity !== job.environment_id)
          throw new Error('environment-changed')
        // Address history can include outgoing calls. Bind only this deployment's target.
        if (write.evidence.address === job.address) {
          await exactEnvironment()
          const stored = await db.rpc('record_write_receipt_observation', {
            p_evidence: write.evidence,
            p_details: write.receipt
          })
          if (stored.error) throw new Error('evidence-unavailable')
          outcome = 'observed'
        }
      } else if (write.status === 'pending') throw new Error('evidence-unavailable')
      else {
        const deployment = await inspectDeployment(job.network, job.address, hash)
        if (deployment.status === 'confirmed') {
          if (deployment.environment.identity !== job.environment_id)
            throw new Error('environment-changed')
          await exactEnvironment()
          await storeConfirmedDeployment(deployment)
          outcome = 'observed'
        } else if (deployment.status === 'pending') throw new Error('evidence-unavailable')
      }
      await checkpoint(outcome)
      cursor++
      processed++
    }
    await checkpoint(cursor === hashes.length ? 'complete' : 'yield')
    return {
      claimed: true,
      processed,
      remaining: hashes.length - cursor,
      environmentId: job.environment_id
    }
  } catch (error) {
    const reason =
      error instanceof Error &&
      [
        'unsupported-history',
        'response-limit',
        'environment-changed',
        'evidence-unavailable'
      ].includes(error.message)
        ? error.message
        : error instanceof Error && error.message.includes('exceeded the supported size')
          ? 'response-limit'
          : 'rpc-unavailable'
    await checkpoint(reason)
    return { claimed: true, processed, reason }
  }
}
