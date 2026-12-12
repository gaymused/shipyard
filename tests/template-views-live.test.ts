import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { getAddress } from 'viem'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { TEMPLATES } from '@/lib/genlayer/templates'
import { TEMPLATE_SOURCE_HASHES } from '@/lib/genlayer/template-sources.generated'
import { createReadClient } from '@/lib/genlayer/client'
import { inspectDeployment, exactSourceHash } from '@/lib/records/evidence'
import { verifyNetwork } from '@/lib/genlayer/capabilities'
import { NETWORKS } from '@/lib/genlayer/networks'

type ReadCase = [method: string, args: Array<string | number | boolean>, expected: string | boolean]
const cases: Record<string, ReadCase[]> = {
  'hello-world': [['get_greeting', [], 'Hello World!']],
  'simple-counter': [['get_count', [], '0']],
  'key-value-store': [
    ['get', ['qualification-missing-key'], ''],
    ['has', ['qualification-missing-key'], false]
  ],
  'wizard-of-coin': [['get_have_coin', [], true]],
  'content-oracle': [
    ['get_last_answer', [], ''],
    ['get_last_question', [], '']
  ],
  'prediction-market': [
    ['get_question', [], 'Did the specified event occur by the configured evidence cutoff?'],
    ['get_outcome', [], ''],
    ['is_resolved', [], false]
  ],
  'simple-dao': [
    ['get_proposal', [], 'Increase contributor rewards by 10%'],
    ['get_votes', [], 'For: 0, Against: 0'],
    ['passed', [], false]
  ],
  escrow: [
    ['get_status', [], 'pending'],
    [
      'get_details',
      [],
      'Buyer: ' +
        getAddress('0x95ee422a194b2ad0e493ed1e3aecb94f8a034ddc') +
        ', Seller: 0x' +
        '2'.repeat(40) +
        ', Amount: 100, Status: pending'
    ]
  ],
  'web-data-aggregator': [
    ['get_topic', [], 'Artificial Intelligence trends'],
    ['get_summary', [], '']
  ],
  'token-price-tracker': [
    ['get_token', [], 'BTC'],
    ['get_price', [], ''],
    ['get_last_updated', [], '0']
  ],
  'ai-fact-checker': [
    ['get_verdict', [], ''],
    ['get_reasoning', [], ''],
    ['get_last_claim', [], '']
  ],
  crowdfunding: [
    ['get_contribution', ['0x' + '1'.repeat(40)], '0'],
    ['get_progress', [], '0/1000 (0%)'],
    ['is_goal_reached', [], false],
    ['get_title', [], 'Community Solar Panel Project']
  ],
  'sports-bet-resolver': [
    ['get_my_points', [], '0'],
    ['get_points', ['0x' + '1'.repeat(40)], '0']
  ],
  'github-profile-vault': [
    ['has_profile', ['shipyard-qualification'], false],
    ['get_summary', ['shipyard-qualification'], 'Not yet stored.']
  ],
  'evolving-story': [
    [
      'get_full_story',
      [],
      '# The Last Algorithm\n\n\n**Chapter 1:** In 2089 the last human programmer discovered a line of code no machine could write.'
    ],
    ['get_chapter_count', [], '1'],
    [
      'get_chapter',
      [0],
      'In 2089 the last human programmer discovered a line of code no machine could write.'
    ],
    ['get_chapter', [-1], '']
  ],
  'digital-pet': [
    [
      'get_stats',
      [],
      'Name: Pixel | Species: cyber-dragon | Mood: neutral | Hunger: 5/10 | Happiness: 7/10 | Energy: 8/10 | Age: 0 interactions'
    ],
    ['get_last_response', [], 'Pixel the cyber-dragon has just been born!']
  ],
  'self-updating-knowledge-base': [
    ['get_sources_count', [], '0'],
    ['get_source_log', [], ''],
    [
      'get_knowledge',
      [],
      'Knowledge base initialised for topic: Artificial Intelligence. No sources ingested yet.'
    ]
  ],
  'adaptive-persona': [
    ['get_personality', [], 'curious and empathetic'],
    ['get_interaction_count', [], '0'],
    ['get_memory', [-1], '']
  ],
  'debate-arena': [
    ['get_verdict', [], ''],
    ['get_winner', [], ''],
    ['get_argument_count', [], 'Pro-AI: 0, Against-AI: 0']
  ],
  'living-constitution': [
    [
      'get_constitution',
      [],
      'Article I: The deployer administers this demonstration. Article II: Only the owner may propose changes. Article III: No voting or treasury transfers are implemented.'
    ],
    ['get_version', [], '1'],
    ['get_amendment_count', [], '0'],
    ['get_amendment_log', [], '']
  ]
}

describe.runIf(process.env.SHIPYARD_TEMPLATE_VIEWS === '1')(
  'actual template initial-state views',
  () => {
    afterAll(() => vi.restoreAllMocks())
    it('checks all twenty exact-source deployments and their selected public views without sending transactions', async () => {
      const selectedNetwork = process.env.SHIPYARD_TEMPLATE_NETWORK ?? 'studionet'
      if (selectedNetwork !== 'studionet' && selectedNetwork !== 'studio-dev')
        throw new Error('Choose a supported hosted view-qualification environment.')
      const networkId = selectedNetwork
      // Keep this bulk qualification below the hosted RPC's request ceiling.
      // This affects this opt-in read-only test only, never application traffic.
      const nativeFetch = globalThis.fetch
      let gate = Promise.resolve()
      let lastStarted = 0
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : String(input))
        if (url.hostname === new URL(NETWORKS[networkId].rpcUrl).hostname) {
          const previous = gate
          let release!: () => void
          gate = new Promise<void>((resolve) => {
            release = resolve
          })
          await previous
          await new Promise((resolve) =>
            setTimeout(resolve, Math.max(0, 2500 - (Date.now() - lastStarted)))
          )
          lastStarted = Date.now()
          release()
        }
        return nativeFetch(input, init)
      })
      const ledger = JSON.parse(readFileSync(networkId === 'studionet' ? '.qualification/template-executions.json' : '.qualification/template-executions-studio-dev.json', 'utf8'))
      const account = ledger.observations[0].transaction.account
      const reader = await createReadClient(networkId, account)
      const capability = await verifyNetwork(networkId)
      const selectedIds =
        process.env.SHIPYARD_TEMPLATE_IDS?.split(',') ?? TEMPLATES.map((template) => template.id)
      if (
        !selectedIds.length ||
        selectedIds.some((id) => !TEMPLATES.some((template) => template.id === id))
      )
        throw new Error('Choose supported template identities for the view check.')
      const path = networkId === 'studionet' ? '.qualification/template-views.json' : '.qualification/template-views-studio-dev.json'
      const retained = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')).observations : []
      const observations: unknown[] = retained.filter(
        (entry: { id: string }) => !selectedIds.includes(entry.id)
      )
      const failures: string[] = []
      for (const template of TEMPLATES) {
        if (!selectedIds.includes(template.id)) continue
        const item = ledger.observations.find(
          (entry: { id: string; sourceHash: string }) =>
            entry.id === template.id && entry.sourceHash === TEMPLATE_SOURCE_HASHES[template.id]
        )
        const checks: unknown[] = []
        let stage = 'deployment-evidence'
        try {
          expect(cases[template.id]?.length).toBeGreaterThan(0)
          expect(item?.transaction?.successful).toBe(true)
          const evidence = await inspectDeployment(
            networkId,
            item.transaction.contractAddress,
            item.transaction.hash,
            {
              reader: async () => reader,
              verify: async () => capability
            }
          )
          expect(evidence.status).toBe('confirmed')
          if (evidence.status !== 'confirmed' || evidence.evidence.source === undefined)
            throw new Error('Exact deployment source was unavailable')
          expect(await exactSourceHash(evidence.evidence.source)).toBe(
            TEMPLATE_SOURCE_HASHES[template.id]
          )
          for (const [method, args, expected] of cases[template.id]) {
            stage = `read:${method}`
            let actual: unknown
            try {
              actual = await reader.readContract({
                address: item.transaction.contractAddress,
                functionName: method,
                args
              })
            } catch (cause) {
              checks.push({
                method,
                args,
                attempt: 1,
                status: 'unavailable',
                errorType: cause instanceof Error ? cause.name : 'unknown'
              })
              // Retrying an idempotent view is safe; a second failure remains a
              // failed observation. Value assertions are never retried or weakened.
              await new Promise((resolve) => setTimeout(resolve, 4000))
              actual = await reader.readContract({
                address: item.transaction.contractAddress,
                functionName: method,
                args
              })
            }
            stage = `assert:${method}`
            if (typeof expected === 'boolean') expect(actual).toBe(expected)
            else expect(String(actual)).toBe(expected)
            checks.push({
              method,
              args,
              expected,
              actual: typeof actual === 'bigint' ? actual.toString() : actual
            })
          }
          observations.push({
            id: template.id,
            sourceHash: TEMPLATE_SOURCE_HASHES[template.id],
            environment: evidence.environment.identity,
            address: item.transaction.contractAddress,
            status: 'passed',
            checks
          })
        } catch (cause) {
          failures.push(template.id)
          observations.push({
            id: template.id,
            status: 'failed',
            stage,
            errorType: cause instanceof Error ? cause.name : 'unknown',
            checks,
            reason:
              'Deployment evidence or expected initial view did not match; inspect this template before behavioral qualification.'
          })
        }
        writeFileSync(
          path,
          JSON.stringify(
            {
              checkedAt: new Date().toISOString(),
              scope: 'selected actual initial-state views, not complete VM method behavior',
              transactionsSent: 0,
              observations
            },
            null,
            2
          )
        )
        console.log(
          JSON.stringify({
            template: template.id,
            checks: checks.length,
            status: failures.includes(template.id) ? 'failed' : 'passed'
          })
        )
      }
      expect(failures).toEqual([])
      expect(observations).toHaveLength(20)
      expect(observations.every((entry) => (entry as { status: string }).status === 'passed')).toBe(
        true
      )
    }, 600_000)
  }
)
