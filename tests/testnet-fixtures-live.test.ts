import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { chains, createClient } from 'genlayer-js'
import { TransactionHashVariant } from 'genlayer-js/types'
import { rpcRequest, record } from '@/lib/genlayer/rpc'

// Opt-in public deterministic reads. Never loads credentials, signs, simulates,
// deploys or invokes third-party writes. Source drift fails before gen_call.
const fixtures = [
  {
    preset: 'testnetClarke', host: 'rpc.clarke.genlayer.com',
    address: '0x6f6b247901328ef77f0c434feb517da6a01c5a2b',
    codeHash: '033db99106e6bf7722f0d68158dd0327142890a493fbc1c22892486a2a5bd5ea',
    method: 'get_version', expected: '2',
    txId: '0xcb921dd40dd00e366b9000ec2a43d77f1c4295eeed8e4abe1d0d8377d1eaf8e2',
  },
  {
    preset: 'testnetBradbury', host: 'rpc.bradbury.genlayer.com',
    address: '0xd0ce1a477eeeb5233acae2b06d5b1f087383f6c9',
    codeHash: 'e6bfcbf90db55b106d5d96dfd4b9c29b2e8c031454fcc0f19b972853570a970e',
    method: 'get_have_coin', expected: true,
    txId: '0x8226507e759ca718075e5e60591212d80759c547b12999422923d87e9551fb06',
  },
] as const

describe.runIf(process.env.SHIPYARD_TESTNET_FIXTURE_READS === '1')('dated testnet read fixtures', () => {
  afterEach(() => vi.unstubAllGlobals())
  for (const fixture of fixtures) {
    it(`${fixture.preset} binds inspected bytes, deterministic read and finalized receipt`, async () => {
      const realFetch = globalThis.fetch
      let calls = 0
      // Guard the SDK transport as well as direct RPCs. No write fallback, wallet
      // provider, endpoint override from environment or unbounded retries.
      vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
        const target = new URL(String(url))
        const body = JSON.parse(String(init?.body))
        if (target.href !== `https://${fixture.host}/` || ++calls > 16 ||
            !['gen_getContractCode', 'gen_getContractSchema', 'gen_call', 'gen_getTransactionReceipt', 'gen_getTransactionLifecycle'].includes(body.method))
          throw new Error('Read fixture transport rejected the request.')
        if (body.method === 'gen_call' &&
            (body.params?.[0]?.type !== 'read' || body.params[0].to !== fixture.address))
          throw new Error('Only the fixed read fixture is permitted.')
        const response = await realFetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8_000) })
        const reader = response.body?.getReader()
        if (!reader) throw new Error('Empty read fixture response.')
        const chunks: Uint8Array[] = []
        let bytes = 0
        try {
          for (;;) {
            const chunk = await reader.read()
            if (chunk.done) break
            bytes += chunk.value.length
            if (bytes > 262144) throw new Error('Read fixture response exceeded limit.')
            chunks.push(chunk.value)
          }
        } finally { await reader.cancel().catch(() => {}) }
        return new Response(Buffer.concat(chunks), { status: response.status, headers: response.headers })
      })
      const endpoint = `https://${fixture.host}`
      const code = await rpcRequest(endpoint, 'gen_getContractCode', [{ address: fixture.address, status: 'finalized' }])
      expect(typeof code).toBe('string')
      const bytes = Buffer.from(code as string, 'base64')
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(fixture.codeHash)
      const client = createClient({ chain: { ...chains[fixture.preset], rpcUrls: { default: { http: [endpoint] } } } })
      const schema = await client.getContractSchema(fixture.address)
      expect(schema.methods[fixture.method].readonly).toBe(true)
      expect(await client.readContract({ address: fixture.address, functionName: fixture.method, args: [], transactionHashVariant: TransactionHashVariant.LATEST_FINAL })).toBe(fixture.expected)
      const receipt = record(await rpcRequest(endpoint, 'gen_getTransactionReceipt', [{ txId: fixture.txId }]))
      expect(receipt.id).toBe(fixture.txId)
      expect(receipt.recipient).toBe(fixture.address)
      expect(receipt.statusName).toBe('Finalized')
      expect(receipt.txExecutionResultName).toBe('FinishedWithReturn')
      const lifecycle = record(await rpcRequest(endpoint, 'gen_getTransactionLifecycle', [{ txId: fixture.txId }]))
      expect(lifecycle.storedStatus).toBe('Finalized')
      expect(lifecycle.projectedStatus).toBe('Finalized')
      expect(lifecycle.decisionActive).toBe(false)
    }, 55_000)
  }
})
