import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'

type Schema = {
  safeParse: (input: unknown) => { success: boolean; data?: unknown; error?: { message: string } }
}
let schemas: Record<string, Schema>
let events: Record<string, Schema>
let constants: Record<string, string>
let installedVersion: string
beforeAll(async () => {
  const require = createRequire(import.meta.url)
  const directory = resolve(dirname(require.resolve('@reown/appkit-wallet')), '../src')
  const path = resolve(directory, 'W3mFrameSchema.js')
  const walletModule = await import(/* @vite-ignore */ pathToFileURL(path).href)
  schemas = walletModule
  events = walletModule.W3mFrameSchema
  constants = (
    await import(/* @vite-ignore */ pathToFileURL(resolve(directory, 'W3mFrameConstants.js')).href)
  ).W3mFrameConstants
  installedVersion = createRequire(path)('zod/package.json').version
}, 60_000)

describe('patched AppKit frame validation', () => {
  it('resolves the reviewed patched validator for the actual wallet consumer', () => {
    expect(installedVersion).toBe('4.6.7')
  })
  it('accepts wallet chain, signing, transaction, and theme requests without changing values', () => {
    const cases = [
      {
        type: constants.APP_SWITCH_NETWORK,
        payload: { chainId: 61999, rpcUrl: 'https://example.com/rpc' }
      },
      {
        type: constants.APP_RPC_REQUEST,
        payload: {
          method: 'personal_sign',
          params: ['0x1234', '0x' + '1'.repeat(40)],
          chainId: 'eip155:61999'
        }
      },
      {
        type: constants.APP_RPC_REQUEST,
        payload: {
          method: 'eth_sendTransaction',
          params: [{ to: '0x' + '2'.repeat(40), value: '0x0', data: '0x1234' }]
        }
      },
      {
        type: constants.APP_SYNC_THEME,
        payload: {
          themeMode: 'dark',
          themeVariables: { '--w3m-font-size-master': 12 },
          w3mThemeVariables: { color: '#000' }
        }
      }
    ]
    for (const input of cases)
      expect(events.appEvent.safeParse(input)).toEqual({ success: true, data: input })
  })
  it('preserves successful, error, session, and connected-account frame payloads', () => {
    for (const input of [
      { type: constants.FRAME_READY, payload: { version: '4' } },
      { type: constants.FRAME_RPC_REQUEST_SUCCESS, payload: '0x' + 'a'.repeat(64) },
      {
        type: constants.FRAME_RPC_REQUEST_ERROR,
        payload: { message: 'User rejected the request.' }
      },
      { type: constants.FRAME_SESSION_UPDATE, payload: { token: 'test-session-token' } },
      {
        type: constants.FRAME_GET_USER_SUCCESS,
        payload: {
          address: '0x' + '1'.repeat(40),
          chainId: 61999,
          accounts: [{ address: '0x' + '1'.repeat(40), type: 'eoa' }]
        }
      }
    ])
      expect(events.frameEvent.safeParse(input)).toEqual({ success: true, data: input })
  })
  it('rejects malformed frames, account collections, theme values, and transaction call targets', () => {
    for (const input of [
      null,
      {},
      { type: constants.FRAME_READY, id: 123 },
      {
        type: constants.FRAME_GET_USER_SUCCESS,
        payload: { address: 'test', chainId: true, accounts: [null] }
      }
    ]) {
      const result = events.frameEvent.safeParse(input)
      expect(result.success).toBe(false)
      expect(typeof result.error?.message).toBe('string')
    }
    expect(schemas.AppSyncThemeRequest.safeParse({ themeVariables: { invalid: [] } }).success).toBe(
      false
    )
    expect(
      schemas.WalletSendCallsRequest.safeParse({
        method: 'wallet_sendCalls',
        params: [{ calls: [{ to: 'invalid' }] }]
      }).success
    ).toBe(false)
    expect(
      events.appEvent.safeParse({
        type: constants.APP_RPC_REQUEST,
        payload: { method: 'personal_sign', params: false }
      }).success
    ).toBe(false)
  })
})
