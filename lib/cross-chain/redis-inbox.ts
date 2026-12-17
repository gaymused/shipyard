import 'server-only'
import type { DurableInbox, InboxRecord } from './receiver'

export interface InboxRedis {
  eval(script: string, keys: string[], args: string[]): Promise<unknown>
}
// One Redis key contains both replay identity and complete inbox record, so a
// partial second write cannot lose the payload or permit replay. No TTL/delete.
export const ADMIT_INBOX_RECORD = `
  if redis.call('GET', KEYS[2]) ~= ARGV[3] then return 'disabled' end
  local previous = redis.call('GET', KEYS[1])
  if previous then
    local value = cjson.decode(previous)
    if value.digest == ARGV[1] then return 'duplicate' end
    return 'conflict'
  end
  redis.call('SET', KEYS[1], ARGV[2])
  return 'accepted'
`

/** Candidate backend, not automatically wired to any runtime. Operators must
 * qualify persistence, non-eviction, access controls, capacity and backup/restore.
 * Redis loss/eviction destroys replay protection; a URL alone cannot qualify it. */
export function redisInbox(redis: InboxRedis): DurableInbox {
  return {
    async admit(record: InboxRecord) {
      if (!/^[a-zA-Z0-9:._-]{1,256}$/.test(record.policyId) || !/^[a-zA-Z0-9:._-]{1,256}$/.test(record.policyVersion))
        throw new Error('Invalid receiver policy identity.')
      if (!/^0x[0-9a-f]{64}$/i.test(record.replayKey) || !/^0x[0-9a-f]{64}$/i.test(record.digest))
        throw new Error('Invalid inbox identity.')
      const serialized = JSON.stringify(record)
      if (new TextEncoder().encode(serialized).byteLength > 150000)
        throw new Error('Inbox record exceeds storage bound.')
      const result = await redis.eval(ADMIT_INBOX_RECORD,
        [`shipyard:cross-chain:inbox:v1:${record.replayKey.toLowerCase()}`,
          `shipyard:cross-chain:gate:v1:${record.policyId}`], [record.digest, serialized, record.policyVersion])
      if (result !== 'accepted' && result !== 'duplicate' && result !== 'conflict' && result !== 'disabled')
        throw new Error('Inbox admission outcome unavailable.')
      return result
    }
  }
}
