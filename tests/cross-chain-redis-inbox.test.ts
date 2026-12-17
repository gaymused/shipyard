import { expect, it, vi } from 'vitest'
import { redisInbox, ADMIT_INBOX_RECORD } from '@/lib/cross-chain/redis-inbox'
import type { InboxRecord } from '@/lib/cross-chain/receiver'

it('uses one atomic record/key without replay expiry and rejects ambiguous responses', async () => {
  const evalScript = vi.fn(async () => 'accepted' as unknown)
  const backend = redisInbox({ eval: evalScript })
  const record = { policyId: 'fixture', policyVersion: '1', replayKey: `0x${'a'.repeat(64)}`, digest: `0x${'b'.repeat(64)}`, payloadHex: '0x01' } as InboxRecord
  expect(await backend.admit(record)).toBe('accepted')
  expect(evalScript).toHaveBeenCalledWith(ADMIT_INBOX_RECORD,
    [`shipyard:cross-chain:inbox:v1:${record.replayKey}`, 'shipyard:cross-chain:gate:v1:fixture'], [record.digest, JSON.stringify(record), '1'])
  expect(ADMIT_INBOX_RECORD).not.toMatch(/EXPIRE|DEL|\bEX\b/)
  evalScript.mockResolvedValueOnce(null)
  await expect(backend.admit(record)).rejects.toThrow('unavailable')
  evalScript.mockRejectedValueOnce(new Error('timeout'))
  await expect(backend.admit(record)).rejects.toThrow('timeout')
})
