import { readFileSync, writeFileSync } from 'node:fs'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { createSiweMessage } from 'viem/siwe'
import { describe, expect, it } from 'vitest'

describe.runIf(process.env.SHIPYARD_SAVED_LIVE === '1')('saved applications hosted journey', () => {
  it('saves an exact deployment, retains watch choices, rejects another wallet, and unsubscribes', async () => {
    const base = new URL(process.env.SHIPYARD_PREVIEW_URL ?? 'http://localhost:3014')
    if (!['localhost', '127.0.0.1'].includes(base.hostname))
      throw new Error('Use the owned local preview.')
    const account = privateKeyToAccount(
      JSON.parse(readFileSync('.qualification/studionet-test-account.json', 'utf8')).privateKey
    )
    const other = privateKeyToAccount(generatePrivateKey())
    async function signIn(wallet: typeof account) {
      const challenge = await fetch(new URL('/api/auth/nonce', base))
      expect(challenge.status).toBe(200)
      const { nonce } = await challenge.json()
      const message = createSiweMessage({
        domain: base.host,
        address: wallet.address,
        uri: base.origin,
        version: '1',
        chainId: 61999,
        nonce,
        issuedAt: new Date(),
        expirationTime: new Date(Date.now() + 300000)
      })
      const response = await fetch(new URL('/api/auth/verify', base), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: challenge.headers
            .getSetCookie()
            .map((v) => v.split(';')[0])
            .join('; ')
        },
        body: JSON.stringify({ message, signature: await wallet.signMessage({ message }) })
      })
      expect(response.status).toBe(200)
      return response.headers
        .getSetCookie()
        .filter((v) => !v.includes('Max-Age=0'))
        .map((v) => v.split(';')[0])
        .join('; ')
    }
    const cookie = await signIn(account),
      stranger = await signIn(other)
    const endpoint = new URL('/api/saved', base)
    const get = (session: string) => fetch(endpoint, { headers: { cookie: session } })
    const post = (session: string, body: Record<string, unknown>) =>
      fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: base.origin, cookie: session },
        body: JSON.stringify(body)
      })
    const workflow = JSON.parse(readFileSync('.qualification/phase8-hosted-workflow.json', 'utf8'))
    expect((await fetch(endpoint)).status).toBe(401)
    const created = await post(cookie, { action: 'save', deploymentId: workflow.deploymentId })
    expect(created.status, await created.clone().text()).toBe(200)
    const { id: collectionId } = await created.json()
    const body = {
      action: 'save',
      collectionId,
      deploymentId: workflow.deploymentId,
      watch: true,
      remove: false
    }
    expect((await post(cookie, body)).status).toBe(200)
    expect(
      (await post(cookie, { action: 'save', deploymentId: workflow.deploymentId })).status
    ).toBe(200)
    const snapshot = await (await get(cookie)).json()
    const saved = snapshot.saved.find(
      (s: { deployment_id: string; collection_id: string }) =>
        s.deployment_id === workflow.deploymentId && s.collection_id === collectionId
    )
    expect(saved.watch).toBe(true)
    expect(saved.environment_id).toMatch(/^studionet:0x[0-9a-f]{64}$/)
    expect(saved.source_hash).toBe(workflow.sourceHash)
    expect((await post(stranger, body)).status).toBe(403)
    expect((await (await get(stranger)).json()).saved).toHaveLength(0)
    expect((await post(cookie, { ...body, watch: false })).status).toBe(200)
    const latest = await (await get(cookie)).json()
    expect(
      latest.saved.find((s: { deployment_id: string }) => s.deployment_id === workflow.deploymentId)
        .watch
    ).toBe(false)
    const source = await fetch(
      new URL(
        `/api/verify?network=studionet&address=${saved.address}&environmentId=${encodeURIComponent(saved.environment_id)}`,
        base
      )
    )
    expect(source.status).toBe(200)
    expect((await source.json()).sourceHash).toBe(workflow.sourceHash)
    const unavailable = await fetch(
      new URL(
        `/api/verify?network=studionet&address=${saved.address}&environmentId=studionet:0x${'f'.repeat(64)}`,
        base
      )
    )
    expect((await unavailable.json()).source).toBeNull()
    for (const session of [cookie, stranger])
      await fetch(new URL('/api/auth/logout', base), {
        method: 'POST',
        headers: { origin: base.origin, cookie: session }
      })
    writeFileSync(
      '.qualification/phase8-saved-live.json',
      JSON.stringify(
        {
          complete: true,
          checkedAt: new Date().toISOString(),
          deploymentId: workflow.deploymentId,
          collectionId,
          environmentId: saved.environment_id,
          checks: [
            'actual EOA SIWE',
            'private saved references',
            'repeat save preserves watch preference',
            'another wallet rejected',
            'unsubscribe persisted',
            'source retrieval bound to original environment'
          ],
          scope:
            'Hosted records and existing deployment only. No external notification, new on-chain action, or paid model request.'
        },
        null,
        2
      )
    )
  }, 120000)
})
