import { readFileSync, writeFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  type Address,
  type Hex,
} from 'viem'
import { createSiweMessage } from 'viem/siwe'

vi.mock('@/lib/redis', () => ({ getRedis: () => null }))
vi.mock('@/lib/ratelimit', () => ({
  getClientIp: () => '127.0.0.1',
  rateLimit: async () => ({ allowed: true }),
}))
import { NETWORKS } from '@/lib/genlayer/networks'
import { issueNonce } from '@/lib/auth/nonces'
import { NONCE_COOKIE, SESSION_COOKIE, verifySessionToken } from '@/lib/auth/session'
import { POST } from '@/lib/auth/verify-handler'

describe.runIf(process.env.SHIPYARD_CONTRACT_WALLET_EVM === '1')(
  'deployed EIP-1271 wallet execution',
  () => {
    const rpc = 'http://127.0.0.1:18549'
    const origin = 'https://shipyard-qualification.test'
    const chain = defineChain({
      id: 61127,
      name: 'Isolated wallet qualification',
      nativeCurrency: { name: 'Test Ether', symbol: 'ETH', decimals: 18 },
      rpcUrls: { default: { http: [rpc] } },
    })
    const reader = createPublicClient({ chain, transport: http(rpc) })
    const wallet = createWalletClient({ chain, transport: http(rpc) })
    const previousRpc = NETWORKS.localnet.chainRpcUrl
    const previousSecret = process.env.SESSION_SECRET
    let accounts: Address[], contract: Address
    beforeAll(async () => {
      process.env.SESSION_SECRET = 'isolated-contract-wallet-qualification-secret'
      NETWORKS.localnet.chainRpcUrl = rpc
      expect(await reader.getChainId()).toBe(61127)
      accounts = await wallet.getAddresses()
      const artifact = JSON.parse(
        readFileSync('.qualification/eip1271/out/EIP1271Wallet.sol/EIP1271Wallet.json', 'utf8')
      )
      const tx = await wallet.deployContract({
        account: accounts[0],
        abi: artifact.abi,
        bytecode: artifact.bytecode.object,
        args: [accounts[0]],
      })
      const receipt = await reader.waitForTransactionReceipt({ hash: tx })
      expect(receipt.status).toBe('success')
      contract = receipt.contractAddress!
      expect(await reader.getCode({ address: contract })).not.toBe('0x')
    }, 60_000)
    afterAll(() => {
      NETWORKS.localnet.chainRpcUrl = previousRpc
      NETWORKS.localnet.chainId = 61127
      if (previousSecret === undefined) delete process.env.SESSION_SECRET
      else process.env.SESSION_SECRET = previousSecret
    })
    async function challenge(chainId = 61127) {
      const nonce = crypto.randomUUID().replaceAll('-', '')
      await issueNonce(nonce, origin)
      const message = createSiweMessage({
        domain: new URL(origin).host,
        uri: origin,
        address: contract,
        version: '1',
        chainId,
        nonce,
        issuedAt: new Date(),
        expirationTime: new Date(Date.now() + 300000),
      })
      return { nonce, message }
    }
    const request = (nonce: string, message: string, signature: Hex) =>
      new NextRequest(origin + '/api/auth/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: `${NONCE_COOKIE}=${nonce}` },
        body: JSON.stringify({ message, signature }),
      })
    it('rejects a non-owner signature, accepts the owner, binds the chain, and rejects replay', async () => {
      const { nonce, message } = await challenge()
      const invalid = await wallet.signMessage({ account: accounts[1], message })
      expect((await POST(request(nonce, message, invalid))).status).toBe(401)
      const valid = await wallet.signMessage({ account: accounts[0], message })
      const response = await POST(request(nonce, message, valid))
      expect(response.status).toBe(200)
      const token = response.cookies.get(SESSION_COOKIE)?.value
      expect(token).toBeTruthy()
      expect(await verifySessionToken(token!)).toMatchObject({
        address: contract.toLowerCase(),
        chainId: 61127,
        verification: 'contract',
      })
      expect((await POST(request(nonce, message, valid))).status).toBe(401)
      writeFileSync(
        '.qualification/contract-wallet-evm.json',
        JSON.stringify(
          {
            checkedAt: new Date().toISOString(),
            engine: 'local Anvil EVM',
            chainId: 61127,
            deployedWallet: contract,
            invalidOwnerRejected: true,
            validOwnerAccepted: true,
            sessionBoundToChain: true,
            replayRejected: true,
            scope:
              'actual EIP-1271 runtime via application handler; excludes mobile connectors and counterfactual wallets',
          },
          null,
          2
        )
      )
    }, 60_000)
    it('rejects a configured endpoint reporting a different chain ID', async () => {
      NETWORKS.localnet.chainId = 61128
      try {
        const { nonce, message } = await challenge(61128)
        const signature = await wallet.signMessage({ account: accounts[0], message })
        expect((await POST(request(nonce, message, signature))).status).toBe(401)
      } finally {
        NETWORKS.localnet.chainId = 61127
      }
    }, 60_000)
  }
)
