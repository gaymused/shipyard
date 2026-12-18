import { readFileSync, writeFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { createHash } from 'node:crypto'
import { privateKeyToAccount } from 'viem/accounts'
import { createSiweMessage } from 'viem/siwe'
import { describe, expect, it } from 'vitest'
import { getSupabaseAdmin } from '@/lib/supabase/server'

describe.runIf(process.env.SHIPYARD_RECEIPTS_LIVE === '1')(
  'persisted public receipt snapshots',
  () => {
    it('enriches existing terminal observations without changing original evidence or broadcasting', async () => {
      Object.assign(process.env, parseEnv(readFileSync('.env.local', 'utf8')))
      const base = new URL(process.env.SHIPYARD_PREVIEW_URL ?? 'http://localhost:3014')
      if (!['localhost', '127.0.0.1'].includes(base.hostname))
        throw new Error('Use the owned local preview.')
      const account = privateKeyToAccount(
        JSON.parse(readFileSync('.qualification/studionet-test-account.json', 'utf8')).privateKey
      )
      const fixture = JSON.parse(readFileSync('.qualification/funded-qualification.json', 'utf8'))
      const saved = JSON.parse(readFileSync('.qualification/phase8-saved-live.json', 'utf8'))
      expect(account.address.toLowerCase()).toBe(fixture.account.toLowerCase())
      const hash = fixture.failed.hash
      const db = getSupabaseAdmin()
      const original = await db
        .from('confirmed_transactions')
        .select('evidence')
        .eq('environment_id', saved.environmentId)
        .eq('tx_id', hash)
        .single()
      expect(original.error).toBeNull()
      const digest = (data: unknown) =>
        createHash('sha256').update(JSON.stringify(data)).digest('hex')
      const originalDigest = digest(original.data)
      const nonceResponse = await fetch(new URL('/api/auth/nonce', base))
      expect(nonceResponse.status).toBe(200)
      const { nonce } = await nonceResponse.json()
      const message = createSiweMessage({
        domain: base.host,
        address: account.address,
        uri: base.origin,
        version: '1',
        chainId: 61999,
        nonce,
        issuedAt: new Date(),
        expirationTime: new Date(Date.now() + 300000)
      })
      const signed = await fetch(new URL('/api/auth/verify', base), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: nonceResponse.headers
            .getSetCookie()
            .map((item) => item.split(';')[0])
            .join('; ')
        },
        body: JSON.stringify({ message, signature: await account.signMessage({ message }) })
      })
      expect(signed.status).toBe(200)
      const cookie = signed.headers
        .getSetCookie()
        .filter((item) => !item.includes('Max-Age=0'))
        .map((item) => item.split(';')[0])
        .join('; ')
      try {
        for (let i = 0; i < 2; i++) {
          const synced = await fetch(new URL('/api/transactions', base), {
            method: 'POST',
            headers: { 'content-type': 'application/json', origin: base.origin, cookie },
            body: JSON.stringify({ network: 'studionet', hash })
          })
          expect(synced.status).toBe(200)
          expect(await synced.json()).toMatchObject({
            phase: 'failed',
            successful: false,
            receiptRecorded: true,
            environmentId: saved.environmentId
          })
        }
        const response = await fetch(
          new URL(`/api/receipts?environmentId=${saved.environmentId}&hash=${hash}`, base)
        )
        expect(response.status).toBe(200)
        expect(response.headers.get('cache-control')).toBe('no-store')
        const receipt = await response.json()
        expect(receipt).toMatchObject({
          identity: { environmentId: saved.environmentId, transactionId: hash },
          action: { method: 'fail' },
          observation: { phase: 'failed', successful: false },
          inputs: { encoding: 'genlayer-calldata', hex: '0x0e00246661696c' },
          result: { base64: 'AmV4aXRfY29kZSAx', code: 'contract_error' },
          fees: {
            deposited: '2365560000018429',
            consumed: '78628000000823',
            refunded: '2286932000017606'
          }
        })
        const after = await db
          .from('confirmed_transactions')
          .select('evidence')
          .eq('environment_id', saved.environmentId)
          .eq('tx_id', hash)
          .single()
        expect(after.error).toBeNull()
        expect(digest(after.data)).toBe(originalDigest)
        const snapshots = await db
          .from('transaction_receipt_observations')
          .select('digest')
          .eq('environment_id', saved.environmentId)
          .eq('tx_id', hash)
        expect(snapshots.error).toBeNull()
        expect(snapshots.data).toHaveLength(1)
        expect(JSON.stringify(receipt)).not.toMatch(
          /node_config|eq_outputs|consensus_data|privateKey/
        )
        writeFileSync(
          '.qualification/phase8-receipts-live.json',
          JSON.stringify(
            {
              complete: true,
              checkedAt: new Date().toISOString(),
              environmentId: saved.environmentId,
              transactionId: hash,
              snapshotDigest: receipt.receiptObservation.sha256,
              checks: [
                'Actual EOA SIWE session',
                'Independent server network read',
                'Exact binary inputs and error result',
                'Exact settled aggregate fee conservation',
                'Repeated sync retained one snapshot',
                'Original lifecycle evidence unchanged',
                'Failed execution remained unsuccessful'
              ],
              scope:
                'Existing network transaction only; no new transaction, external notification or paid model call.'
            },
            null,
            2
          )
        )
      } finally {
        await fetch(new URL('/api/auth/logout', base), { method: 'POST', headers: { origin: base.origin, cookie } })
      }
    }, 120000)
  }
)
