import { describe, expect, it, vi } from 'vitest'
import { sha256, toBytes, bytesToHex } from 'viem'
import type { GenLayerClient } from '@/lib/genlayer/client'
import { verifyAgentWrite, type ExpectedWrite } from '@/lib/handoff/verify-write'
import { readFileSync, writeFileSync } from 'node:fs'
import { abi } from 'genlayer-js'
const code = toBytes('source'),
  bytes = new Uint8Array([14, 0, 1]),
  hash = '0x' + 'f'.repeat(64)
const expected: ExpectedWrite = {
  network: 'studionet',
  environmentId: 'studionet:0x' + 'a'.repeat(64),
  sender: '0x' + 'b'.repeat(40),
  address: '0x' + 'c'.repeat(40),
  sourceHash: sha256(code),
  calldata: bytesToHex(bytes),
  valueBaseUnits: '0',
  maximumInitialDeposit: '100'
}
const tx = {
  hash,
  typeHex: 2,
  sender: expected.sender,
  recipient: expected.address,
  statusName: 'FINALIZED',
  txExecutionResultName: 'FINISHED_WITH_RETURN',
  lifecycle: { state: 'finalized', outcome: 'accepted' },
  data: { calldata: { raw: Array.from(bytes) }, user_value: 0, fee_value: 100 }
}
const fixture = (transaction: unknown = tx) => ({
  identity: vi.fn(async () => expected.environmentId),
  reader: vi.fn(
    async () =>
      ({
        getTransaction: async () => transaction,
        getContractCodeBytes: async () => code
      }) as unknown as GenLayerClient
  )
})
describe('independent agent write verification', () => {
  it('verifies caller intent and execution from fresh evidence', async () => {
    expect(await verifyAgentWrite(hash, expected, fixture())).toMatchObject({
      status: 'successful-finalized',
      intentMatched: true
    })
  })
  it('rejects forged envelope hashes, senders, targets, calldata, values and deposit overruns', async () => {
    for (const modified of [
      { ...tx, hash: '0x' + 'e'.repeat(64) },
      { ...tx, sender: expected.address },
      { ...tx, recipient: expected.sender },
      { ...tx, data: { ...tx.data, calldata: { raw: [0] } } },
      { ...tx, data: { ...tx.data, user_value: 1 } },
      { ...tx, data: { ...tx.data, fee_value: 101 } }
    ]) {
      expect(await verifyAgentWrite(hash, expected, fixture(modified))).toMatchObject({
        status: 'intent-mismatch',
        intentMatched: false
      })
    }
  })
  it('never upgrades protocol finality without accepted execution to success', async () => {
    const result = await verifyAgentWrite(
      hash,
      expected,
      fixture({ ...tx, lifecycle: { state: 'finalized', outcome: 'undetermined' } })
    )
    expect(result).toMatchObject({
      status: 'unsuccessful-or-unresolved-finalized',
      intentMatched: true
    })
  })
  it('requires exact environment identity before and after contract inspection', async () => {
    const f = fixture()
    f.identity
      .mockResolvedValueOnce(expected.environmentId)
      .mockResolvedValueOnce('studionet:reset')
    expect(await verifyAgentWrite(hash, expected, f)).toMatchObject({
      status: 'environment-changed',
      intentMatched: false
    })
    const first = fixture()
    first.identity.mockResolvedValue('studionet:reset')
    await verifyAgentWrite(hash, expected, first)
    expect(first.reader).not.toHaveBeenCalled()
  })
  it('preserves cancellation without reporting it as pending or successful execution', async () => {
    expect(
      await verifyAgentWrite(hash, expected, fixture({ ...tx, statusName: 'CANCELED' }))
    ).toMatchObject({ status: 'cancelled', intentMatched: true })
  })
})
describe.runIf(process.env.SHIPYARD_AGENT_VERIFY_LIVE === '1')(
  'fresh existing transaction intent verification',
  () => {
    it('verifies exact caller intent against the real configured Studio node', async () => {
      const fixture = JSON.parse(readFileSync('.qualification/funded-qualification.json', 'utf8'))
      const release = JSON.parse(readFileSync('.qualification/phase8-hosted-workflow.json', 'utf8'))
      const receipt = JSON.parse(readFileSync('.qualification/phase8-receipts-live.json', 'utf8'))
      const expected: ExpectedWrite = {
        network: 'studionet',
        environmentId: receipt.environmentId,
        sender: fixture.account,
        address: fixture.updated.contractAddress,
        sourceHash: release.sourceHash,
        calldata: bytesToHex(
          abi.calldata.encode(abi.calldata.makeCalldataObject('set_value', [42n], {}))
        ),
        valueBaseUnits: '0',
        maximumInitialDeposit: fixture.updated.fees.deposit
      }
      const result = await verifyAgentWrite(fixture.updated.hash, expected)
      expect(result).toMatchObject({ status: 'successful-finalized', intentMatched: true })
      const base = new URL(process.env.SHIPYARD_PREVIEW_URL ?? 'http://localhost:3014')
      if (!['localhost', '127.0.0.1'].includes(base.hostname))
        throw new Error('Use the owned local preview.')
      const response = await fetch(new URL('/api/handoff/verify-write', base), {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: base.origin },
        body: JSON.stringify({ v: 1, hash: fixture.updated.hash, expected })
      })
      expect(response.status).toBe(200)
      expect(await response.json()).toMatchObject({
        status: 'successful-finalized',
        intentMatched: true,
        verificationVersion: 1
      })
      writeFileSync(
        '.qualification/phase9-independent-write-live.json',
        JSON.stringify(
          {
            complete: true,
            checkedAt: new Date().toISOString(),
            transactionId: fixture.updated.hash,
            environmentId: receipt.environmentId,
            result,
            scope:
              'Existing signed qualification transaction; fresh read-only independent verification only. No newly registered, reviewed or signed agent journey is claimed.'
          },
          null,
          2
        )
      )
    }, 90000)
  }
)
