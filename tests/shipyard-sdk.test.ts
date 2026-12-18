import { describe, expect, it, vi } from 'vitest'
import { createShipyardClient, requireExecution } from '../packages/sdk/src/index'
import { getProductCatalog } from '@/lib/products/catalog'
import { GET, OPTIONS } from '@/app/api/products/route'
import { getPublicNetworkCatalog } from '@/lib/genlayer/networks'

const account = '0x1111111111111111111111111111111111111111'
const observation = () => { const now = Date.now(); return ({ blockchainId: 'genlayer-testnet', chainId: 4221,
  blockNumber: '9007199254740993', blockHash: `0x${'a'.repeat(64)}`,
  checkedAt: new Date(now).toISOString(), expiresAt: new Date(now + 30_000).toISOString(), status: 'observed',
  genesisProvenance: 'official-and-observed', independentlyVerified: false, executionEnabled: false,
  nativeCurrency: { name: 'GEN', symbol: 'GEN', decimals: 18 }, address: account,
  balanceBaseUnits: '900719925474099300000000000000000000' }) }
const client = (value: unknown) => createShipyardClient({ baseUrl: 'https://shipyard.example',
  fetch: vi.fn(async () => Response.json(value)) as typeof fetch })

describe('unpublished read-only SDK', () => {
  it('exposes truthful module status without signing or invented settlement', async () => {
    const sdk = client(getProductCatalog())
    expect(await sdk.faucet.directory()).toEqual((await sdk.products()).faucets)
    for (const productModule of ['faucet', 'guardian', 'bridge', 'crossChain', 'interoperability', 'settlement'] as const) {
      expect(await sdk[productModule].status()).toMatchObject({ module: productModule, availability: 'unavailable',
        executionEnabled: false, provenance: 'validated-catalog-policy' })
      expect(sdk[productModule]).not.toHaveProperty('execute')
      expect(sdk[productModule]).not.toHaveProperty('sign')
    }
  })
  it('rejects promoted or unavailable backing catalogs through every module', async () => {
    const promoted = getProductCatalog()
    const sdk = client({ ...promoted, executionEnabled: true })
    for (const productModule of ['faucet', 'guardian', 'bridge', 'crossChain', 'interoperability', 'settlement'] as const)
      await expect(sdk[productModule].status()).rejects.toMatchObject({ code: 'RESPONSE' })
    const offline = createShipyardClient({ baseUrl: 'https://shipyard.example',
      fetch: vi.fn(async () => new Response(null, { status: 503 })) as typeof fetch })
    await expect(offline.bridge.status()).rejects.toMatchObject({ code: 'HTTP', status: 503 })
  })
  it('projects the authoritative external directory and explicit unavailable execution', async () => {
    const projected = getProductCatalog()
    const response = GET()
    expect(response.status).toBe(200)
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(OPTIONS().status).toBe(204)
    expect(await response.json()).toEqual(projected)
    const result = await client(projected).products()
    expect(result.faucets).toHaveLength(projected.faucets.length)
    expect(result.routes).toEqual([])
    for (const operation of ['managedClaims', 'bridgeExecution', 'crossChainExecution', 'interoperabilityExecution', 'guardianExecution'] as const)
      expect(() => requireExecution(operation)).toThrow(expect.objectContaining({ code: 'UNAVAILABLE' }))
    expect(() => requireExecution('arbitrary' as never)).toThrow(expect.objectContaining({ code: 'INPUT' }))
  })
  it('rejects fabricated route qualification, managed faucets and credentialed links', async () => {
    const projected = getProductCatalog()
    await expect(client({ ...projected, routes: [{ id: 'fabricated' }] }).products()).rejects.toMatchObject({ code: 'RESPONSE' })
    await expect(client({ ...projected, faucets: [{ ...projected.faucets[0], mode: 'managed' }] }).products()).rejects.toMatchObject({ code: 'RESPONSE' })
    await expect(client({ ...projected, faucets: [{ ...projected.faucets[0], url: 'https://user:password@example.com' }] }).products()).rejects.toMatchObject({ code: 'RESPONSE' })
  })
  it('validates the actual catalog projection and excludes unknown response fields', async () => {
    const sdk = client({ sdkVersion: '2.2.0', catalog: getPublicNetworkCatalog(), secret: 'discard' })
    const result = await sdk.networks()
    expect(result.catalog.blockchains).toHaveLength(2)
    expect(result).not.toHaveProperty('secret')
    expect(sdk).not.toHaveProperty('sign')
    expect(sdk).not.toHaveProperty('transfer')
  })
  it('exposes validated historical settlement references without promoting read observations', async () => {
    const catalog = getPublicNetworkCatalog()
    const result = await client({ sdkVersion: '2.2.0', catalog }).networks()
    for (const chain of result.catalog.blockchains) {
      expect(chain.settlementCheckpoint).toEqual(catalog.blockchains.find(item => item.id === chain.id)?.settlementCheckpoint)
      expect(chain.executionEnabled).toBe(false)
      expect(chain.blockchainReads).toBe('unverified')
    }
    const oldCatalog = { ...catalog, blockchains: catalog.blockchains.map(({ settlementCheckpoint: _checkpoint, ...chain }, index) =>
      index === 0 ? { ...chain, settlementCheckpoint: null } : chain) }
    const legacy = await client({ sdkVersion: '2.2.0', catalog: oldCatalog }).networks()
    for (const chain of legacy.catalog.blockchains) expect(chain.settlementCheckpoint).toBeUndefined()
    for (const invalid of [{ hash: `0x${'0'.repeat(64)}` }, { height: '0x00' },
      { verifiedAt: '2026-02-30' }, { confirmationUrl: 'https://user:secret@example.com/tx' }]) {
      const blockchain = catalog.blockchains[0]
      const response = { ...catalog, blockchains: [{ ...blockchain, settlementCheckpoint: { ...blockchain.settlementCheckpoint, ...invalid } }] }
      await expect(client({ sdkVersion: '2.2.0', catalog: response }).networks()).rejects.toMatchObject({ code: 'RESPONSE' })
    }
  })
  it('requires explicit safe origin and bounds timeouts', () => {
    for (const baseUrl of ['http://remote.example', 'https://user:pass@service.example', 'https://service.example/?key=x', 'file:///local', 'https://service.example/path'])
      expect(() => createShipyardClient({ baseUrl })).toThrow()
    expect(() => createShipyardClient({ baseUrl: 'http://127.0.0.1:3000', timeoutMs: 30_001 })).toThrow()
    expect(() => createShipyardClient({ baseUrl: 'http://localhost:3000' })).not.toThrow()
  })
  it('keeps atomic values exact and binds returned identity to the requested chain/account', async () => {
    expect((await client(observation()).readBlockchain('genlayer-testnet', account)).balanceBaseUnits)
      .toBe('900719925474099300000000000000000000')
    await expect(client({ ...observation(), chainId: 42424242 }).readBlockchain('genlayer-testnet', account)).rejects.toMatchObject({ code: 'RESPONSE' })
    await expect(client({ ...observation(), address: `0x${'2'.repeat(40)}` }).readBlockchain('genlayer-testnet', account)).rejects.toMatchObject({ code: 'RESPONSE' })
    await expect(client({ ...observation(), balanceBaseUnits: 123 }).readBlockchain('genlayer-testnet', account)).rejects.toMatchObject({ code: 'RESPONSE' })
    await expect(client({ ...observation(), balanceBaseUnits: (2n ** 256n).toString() }).readBlockchain('genlayer-testnet', account)).rejects.toMatchObject({ code: 'RESPONSE' })
  })
  it('never falls back or sends credentials or redirects after provider failure', async () => {
    const fetcher = vi.fn(async () => { throw new Error('sensitive-provider-detail') })
    const sdk = createShipyardClient({ baseUrl: 'https://service.example', fetch: fetcher as typeof fetch })
    await expect(sdk.readBlockchain('genlayer-testnet')).rejects.toMatchObject({ code: 'TRANSPORT', message: 'The service read failed.' })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0]).toEqual([new URL('https://service.example/api/networks/read?blockchain=genlayer-testnet'), expect.objectContaining({ method: 'GET', credentials: 'omit', redirect: 'error' })])
  })
  it('rejects unsafe inputs before making requests', async () => {
    const fetcher = vi.fn()
    const sdk = createShipyardClient({ baseUrl: 'https://service.example', fetch: fetcher })
    await expect(sdk.readBlockchain('mainnet' as never)).rejects.toMatchObject({ code: 'INPUT' })
    await expect(sdk.readBlockchain('genlayer-testnet', 'bad')).rejects.toMatchObject({ code: 'INPUT' })
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('sanitizes malformed, oversized, HTTP and false execution claims', async () => {
    for (const response of [new Response('private malformed details'), new Response('x'.repeat(262_145))]) {
      const sdk = createShipyardClient({ baseUrl: 'https://service.example', fetch: vi.fn(async () => response) as typeof fetch })
      await expect(sdk.networks()).rejects.toMatchObject({ code: 'RESPONSE' })
    }
    const sdk = createShipyardClient({ baseUrl: 'https://service.example', fetch: vi.fn(async () => new Response('private details', { status: 429 })) as typeof fetch })
    await expect(sdk.networks()).rejects.toMatchObject({ code: 'HTTP', status: 429, message: 'The service could not complete the read.' })
    await expect(client({ ...observation(), executionEnabled: true }).readBlockchain('genlayer-testnet', account)).rejects.toMatchObject({ code: 'RESPONSE' })
  })
  it('rejects stale, future, unbounded and invalid snapshot observations with safe typed errors', async () => {
    const now = Date.now()
    const overrides = [
      { checkedAt: new Date(now - 60_000).toISOString(), expiresAt: new Date(now - 30_000).toISOString() },
      { checkedAt: new Date(now + 10_000).toISOString(), expiresAt: new Date(now + 30_000).toISOString() },
      { expiresAt: new Date(now + 120_000).toISOString() },
      { blockHash: `0x${'0'.repeat(64)}` }, { blockNumber: (2n ** 256n).toString() },
      { blockNumber: 'private-provider-detail' }, { checkedAt: {} },
    ]
    for (const change of overrides)
      await expect(client({ ...observation(), ...change }).readBlockchain('genlayer-testnet', account))
        .rejects.toMatchObject({ name: 'ShipyardError', code: 'RESPONSE', message: 'The service returned an unsupported response.' })
  })
})
