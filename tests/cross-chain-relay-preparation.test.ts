import { expect, it } from 'vitest'
import { encodeAbiParameters, parseAbiParameters, toHex, type Hex } from 'viem'
import { prepareLocalFoundationRelay, type RelayPreparationManifest, type RelaySourceWitness } from '@/lib/cross-chain/relay-preparation'
import { encodeDemonstrationPayload } from '@/lib/cross-chain/templates'
const h = (x: string) => `0x${x.repeat(64)}` as Hex
const word = (x: string) => `0x${'0'.repeat(24)}${x.repeat(40)}` as Hex
function fixture() {
  const manifest: RelayPreparationManifest = { id: 'local-fixture', version: '1',
    sourceChain: { chainId: 4221, genesisHash: h('a') }, destinationChain: { chainId: 84532, genesisHash: h('b') },
    sourceDeployment: 'clarke-fixture', destinationDeployment: 'local-only', sourceProviders: ['local-a', 'local-b'], sourceEid: 30184,
    sourceSender: word('1'), target: word('2'), expiresAt: 2000 }
  const encoded = encodeAbiParameters(parseAbiParameters('uint16,bytes32,uint32,bytes32,bytes32,bytes'),
    [1, h('c'), 30184, word('1'), word('2'), toHex(encodeDemonstrationPayload({ kind: 'hello', text: 'Offline only' }))])
  const witness: RelaySourceWitness = { providerId: 'local-a', sourceDeployment: manifest.sourceDeployment,
    chainId: 4221, genesisHash: h('a'), transactionHash: h('d'), blockNumber: 1n, blockHash: h('e'),
    finalizedHeight: 1n, canonical: true, finalized: true, observedAt: 999, encoded }
  return { manifest, witnesses: [witness, { ...witness, providerId: 'local-b' }], now: 1000,
    emergency: { disableAll: false, disabledRoutes: [], disabledChains: [], disableNewMessages: false } }
}
it('prepares a bounded local nonfinancial candidate without delivery or authentication claims', () => {
  expect(prepareLocalFoundationRelay(fixture())).toMatchObject({ executionEnabled: false, authorizationToSend: false,
    envelope: { authenticated: false }, payload: { kind: 'hello' } })
})
it('rejects observer disagreement, stale/unfinalized/wrong deployment and malformed authority', () => {
  for (const attack of ['same-provider', 'foreign-provider', 'hash', 'deployment', 'stale', 'unfinalized', 'truthy']) {
    const f = fixture(), w = f.witnesses[1]
    if (attack === 'same-provider') w.providerId = f.witnesses[0].providerId
    if (attack === 'foreign-provider') w.providerId = 'unreviewed-source'
    if (attack === 'hash') w.blockHash = h('f')
    if (attack === 'deployment') w.sourceDeployment = 'foreign'
    if (attack === 'stale') w.observedAt = -60001
    if (attack === 'unfinalized') w.finalizedHeight = 0n
    if (attack === 'truthy') w.canonical = 'true' as unknown as boolean
    expect(() => prepareLocalFoundationRelay(f)).toThrow()
  }
})
it('rejects paused, unconfigured, Mainnet, wrong EID and financial payload candidates', () => {
  for (const attack of ['pause', 'unconfigured', 'mainnet', 'same-chain', 'eid', 'financial']) {
    const f = fixture()
    if (attack === 'pause') f.emergency.disableAll = true
    if (attack === 'unconfigured') f.emergency.disableNewMessages = undefined as unknown as boolean
    if (attack === 'mainnet') f.manifest.destinationChain.chainId = 42424242
    if (attack === 'same-chain') f.manifest.destinationChain.chainId = f.manifest.sourceChain.chainId
    if (attack === 'eid') f.manifest.sourceEid++
    if (attack === 'financial') for (const w of f.witnesses) w.encoded = encodeAbiParameters(
      parseAbiParameters('uint16,bytes32,uint32,bytes32,bytes32,bytes'), [1, h('c'), 30184, word('1'), word('2'), toHex('{"kind":"transfer","amount":"1"}')])
    expect(() => prepareLocalFoundationRelay(f)).toThrow()
  }
})
