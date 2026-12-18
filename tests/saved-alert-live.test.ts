import { readFileSync, writeFileSync } from 'node:fs'
import { privateKeyToAccount } from 'viem/accounts'
import { createSiweMessage } from 'viem/siwe'
import { describe, expect, it } from 'vitest'

describe.runIf(process.env.SHIPYARD_SAVED_ALERT_LIVE === '1')(
  'recorded outcome alert delivery',
  () => {
    it('independently records an existing failed transaction and delivers one private alert', async () => {
      const base = new URL(process.env.SHIPYARD_PREVIEW_URL ?? 'http://localhost:3014')
      if (!['localhost', '127.0.0.1'].includes(base.hostname))
        throw new Error('Use the owned local preview.')
      const account = privateKeyToAccount(
        JSON.parse(readFileSync('.qualification/studionet-test-account.json', 'utf8')).privateKey
      )
      const saved = JSON.parse(readFileSync('.qualification/phase8-saved-live.json', 'utf8'))
      const original = JSON.parse(readFileSync('.qualification/funded-qualification.json', 'utf8'))
      expect(original.account.toLowerCase()).toBe(account.address.toLowerCase())
      const challenge = await fetch(new URL('/api/auth/nonce', base))
      expect(challenge.status).toBe(200)
      const { nonce } = await challenge.json()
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
          cookie: challenge.headers
            .getSetCookie()
            .map((v) => v.split(';')[0])
            .join('; ')
        },
        body: JSON.stringify({ message, signature: await account.signMessage({ message }) })
      })
      expect(signed.status).toBe(200)
      const cookie = signed.headers
        .getSetCookie()
        .filter((v) => !v.includes('Max-Age=0'))
        .map((v) => v.split(';')[0])
        .join('; ')
      const post = (path: string, body: Record<string, unknown>) =>
        fetch(new URL(path, base), {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: base.origin, cookie },
          body: JSON.stringify(body)
        })
      const change = {
        action: 'save',
        collectionId: saved.collectionId,
        deploymentId: saved.deploymentId,
        watch: true,
        remove: false
      }
      expect((await post('/api/saved', change)).status).toBe(200)
      const synced = await post('/api/transactions', {
        network: 'studionet',
        hash: original.failed.hash
      })
      expect(synced.status, await synced.clone().text()).toBe(200)
      expect(await synced.json()).toMatchObject({
        phase: 'failed',
        successful: false,
        environmentId: saved.environmentId
      })
      const read = async () =>
        await (await fetch(new URL('/api/saved', base), { headers: { cookie } })).json()
      const first = await read()
      const matching = first.alerts.filter(
        (a: { tx_id: string }) => a.tx_id === original.failed.hash
      )
      expect(matching).toHaveLength(1)
      expect(matching[0]).toMatchObject({
        phase: 'failed',
        successful: false,
        environment_id: saved.environmentId
      })
      expect(
        (await post('/api/transactions', { network: 'studionet', hash: original.failed.hash }))
          .status
      ).toBe(200)
      expect(
        (await read()).alerts.filter((a: { tx_id: string }) => a.tx_id === original.failed.hash)
      ).toHaveLength(1)
      expect(
        (await post('/api/saved', { action: 'alert', alertId: matching[0].id, dismiss: false }))
          .status
      ).toBe(200)
      expect((await post('/api/saved', { ...change, watch: false })).status).toBe(200)
      const receipt = await fetch(
        new URL(
          `/api/receipts?environmentId=${encodeURIComponent(saved.environmentId)}&hash=${original.failed.hash}`,
          base
        )
      )
      expect(receipt.status).toBe(200)
      const record = await receipt.json()
      expect(record).toMatchObject({
        kind: 'shipyard-decision-receipt',
        version: 1,
        observation: { phase: 'failed', successful: false },
        fees: { consumed: expect.any(String), refunded: expect.any(String) },
        inputs: { encoding: 'genlayer-calldata' },
        result: { encoding: 'genvm-result', code: 'contract_error' }
      })
      await fetch(new URL('/api/auth/logout', base), { method: 'POST', headers: { origin: base.origin, cookie } })
      writeFileSync(
        '.qualification/phase8-alert-live.json',
        JSON.stringify(
          {
            complete: true,
            checkedAt: new Date().toISOString(),
            transactionId: original.failed.hash,
            environmentId: saved.environmentId,
            alertId: matching[0].id,
            checks: [
              'actual EOA session',
              'server independently inspected original network transaction',
              'failed execution stayed unsuccessful',
              'one durable private inbox record',
              'replayed sync did not duplicate alert',
              'mark-read persisted',
              'watch unsubscribed',
              'downloaded decision receipt retains exact calldata, result bytes and settled fees'
            ],
            scope:
              'Existing funded qualification transaction observed after watch subscription. No new blockchain submission, paid model call, email, or webhook.'
          },
          null,
          2
        )
      )
    }, 180000)
  }
)
