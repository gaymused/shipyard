import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { describe, expect, it } from 'vitest'
import { inspectDeployment, exactSourceHash } from '@/lib/records/evidence'
import { storeConfirmedDeployment } from '@/lib/records/store'
import { getSupabaseAdmin } from '@/lib/supabase/server'
import { inspectWrite } from '@/lib/records/write-evidence'

describe.runIf(process.env.SHIPYARD_RECORDS_LIVE === '1')(
  'existing funded Studionet receipt admission',
  () => {
    it('stores only re-read chain evidence and confirms the same identity idempotently', async () => {
      Object.assign(process.env, parseEnv(readFileSync('.env.local', 'utf8')))
      const fixture = JSON.parse(readFileSync('.qualification/funded-qualification.json', 'utf8'))
      const transaction = fixture.deployed
      let result = await inspectDeployment(
        'studionet',
        transaction.contractAddress,
        transaction.hash
      )
      if (result.status === 'pending')
        result = await inspectDeployment('studionet', transaction.contractAddress, transaction.hash)
      expect(result.status, result.status === 'confirmed' ? '' : result.reason).toBe('confirmed')
      if (result.status !== 'confirmed') return
      expect(result.evidence.sender).toBe(fixture.account.toLowerCase())
      expect(result.evidence.source).toContain('class QualificationProbe')
      const first = await storeConfirmedDeployment(result)
      const second = await storeConfirmedDeployment(result)
      expect(first).toBe(second)
      const { data, error } = await getSupabaseAdmin()
        .from('contract_deployments')
        .select('source_hash,address,deploy_tx,deployer_wallet')
        .eq('id', first)
        .single()
      expect(error).toBeNull()
      expect(data?.source_hash).toBe(await exactSourceHash(result.evidence.source!))
      expect(data?.address).toBe(transaction.contractAddress.toLowerCase())
      expect(data?.deploy_tx).toBe(transaction.hash.toLowerCase())
    }, 120_000)
    it('stores the existing successful write from fresh sender and environment evidence', async () => {
      Object.assign(process.env, parseEnv(readFileSync('.env.local', 'utf8')))
      const fixture = JSON.parse(readFileSync('.qualification/funded-qualification.json', 'utf8'))
      const result = await inspectWrite('studionet', fixture.updated.hash)
      expect(result.status, result.status === 'observed' ? '' : result.reason).toBe('observed')
      if (result.status !== 'observed') return
      expect(result.evidence).toMatchObject({
        sender: fixture.account.toLowerCase(),
        phase: 'finalized',
        successful: true,
      })
      const db = getSupabaseAdmin()
      expect(
        (
          await db
            .from('consensus_environments')
            .upsert(result.environment, { onConflict: 'identity', ignoreDuplicates: true })
        ).error
      ).toBeNull()
      expect(
        (await db.rpc('record_write_observation', { p_evidence: result.evidence })).error
      ).toBeNull()
      expect(
        (await db.rpc('record_write_observation', { p_evidence: result.evidence })).error
      ).toBeNull()
      const stored = await db
        .from('confirmed_transactions')
        .select('sender,address,phase,successful')
        .eq('environment_id', result.environment.identity)
        .eq('tx_id', result.evidence.tx_id)
        .single()
      expect(stored.error).toBeNull()
      expect(stored.data).toMatchObject({
        sender: fixture.account.toLowerCase(),
        phase: 'finalized',
        successful: true,
      })
    }, 120000)
  }
)
