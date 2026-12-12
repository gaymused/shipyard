import { describe, expect, it } from 'vitest'
import { TEMPLATES } from '@/lib/genlayer/templates'
import { TEMPLATE_SOURCE_HASHES } from '@/lib/genlayer/template-sources.generated'
import { templateStatus } from '@/lib/genlayer/template-status'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { keccak256, toHex } from 'viem'
import { parseFeeProfile } from '@/lib/genlayer/fees'

describe('versioned example qualifications', () => {
  it('binds every observation to exact canonical source bytes and preserves qualification limits', () => {
    expect(TEMPLATES).toHaveLength(20)
    for (const template of TEMPLATES) {
      const hash = `0x${createHash('sha256').update(template.source, 'utf8').digest('hex')}`
      expect(TEMPLATE_SOURCE_HASHES[template.id]).toBe(hash)
      const status = templateStatus(template.id)
      expect(status?.sourceHash).toBe(hash)
      expect(status?.runtimeSchema.studionet.status).toBe('schema-checked')
      expect(status?.runtimeSchema['studio-dev'].status).toBe('schema-checked')
      expect(status?.vmBehavior).toBe('selected-live-scenarios-passed')
      expect(status?.feeProfile).toBe('partial-observed-profile')
      expect(status?.feeEvidence?.sourceSha256).toBe(hash)
      expect(status?.feeEvidence?.sourceKeccak).toBe(keccak256(toHex(template.source)))
      expect(status?.feeEvidence?.finalizedObservations).toBeGreaterThan(0)
      const profile = parseFeeProfile(
        readFileSync(`public/examples/fee-profiles/${template.id}.json`, 'utf8')
      )
      expect(profile.sourceHash).toBe(status?.feeEvidence?.sourceKeccak)
      expect(profile.network).toBe('studionet')
      expect(Object.keys(profile.methods).sort()).toEqual(status?.feeEvidence?.methods)
    }
  })
})
