'use client'
import { useState } from 'react'
import { keccak256 } from 'viem'
import { evaluateTransaction, GUARDIAN_POLICY_VERSION, QUALIFIED_EXECUTION_ROUTES } from '@/lib/guardian/policy'
import './labs.css'

function evaluateScenario(scenario: string) {
  const h = (value: string) => `0x${value.repeat(64)}`
  const account = '0x1111111111111111111111111111111111111111', recipient = '0x2222222222222222222222222222222222222222', target = '0x3333333333333333333333333333333333333333'
  const now = 10000, source = { chainId: 4221, genesisHash: h('a') }, destination = { chainId: 84532, genesisHash: h('b') }
  const route = { id: 'isolated-fixture', version: '1', enabled: true, source, destination, target, runtimeHash: h('c'), implementationHash: h('d'), upgradeAuthority: 'offline-fixture', selectors: ['0x12345678'], maxValue: '100', maxFee: '5' }
  const evidence = { id: 'synthetic-case-only', target, routeId: route.id, routeVersion: route.version, observedAt: 1000, expiresAt: now + 1000, source, destination, sourceBlockHash: h('e'), targetRuntimeHash: h('c'), implementationHash: h('d'), upgradeAuthority: route.upgradeAuthority, independentReview: 'synthetic-test-only' }
  const quote = { id: 'fixture-quote', evidenceId: evidence.id, routeId: route.id, routeVersion: route.version, account, recipient, amount: '10', minimumOutput: '9', fee: '1', value: '10', expiresAt: now + 1000, calldataHash: keccak256('0x12345678') }
  const transaction = { chainId: 4221, from: account, to: target, data: '0x12345678', value: '10' }
  if (scenario === 'recipient') quote.recipient = target
  if (scenario === 'calldata') transaction.data = '0x095ea7b3'
  if (scenario === 'expiry') quote.expiresAt = now - 1
  if (scenario === 'identity') evidence.targetRuntimeHash = h('f')
  return evaluateTransaction({ route, evidence, quote, transaction, expectedAccount: account, expectedRecipient: recipient, expectedAmount: '10', emergency: { disableAll: scenario === 'emergency', disabledRoutes: [], disabledChains: [] }, now })
}

export default function GuardianExperience() {
  const [scenario, setScenario] = useState('recipient')
  const result = evaluateScenario(scenario)
  return <div className="px-guardian-lab" id="policy-playground"><div className="px-transfer-top"><span><span className="px-dot" />Policy inspector</span><span>v{GUARDIAN_POLICY_VERSION}</span></div><p className="px-lab-label">Offline demonstration · synthetic fixture</p>
    <label className="px-scenario-label" htmlFor="guardian-scenario">Choose a transaction scenario</label><select id="guardian-scenario" value={scenario} onChange={event => setScenario(event.target.value)}><option value="recipient">Unexpected recipient</option><option value="calldata">Excessive approval selector</option><option value="expiry">Expired quote</option><option value="identity">Runtime identity changed</option><option value="emergency">Emergency disable</option><option value="valid">Bound synthetic fixture</option></select>
    <div className="px-inspection-wire"><span>unsigned proposal</span><div /><span>Guardian</span><div /><span>{result.allowed ? 'fixture passes' : 'denied'}</span></div>
    <div className="px-inspection-details"><div><span>Chain</span><code>4221 / testnet fixture</code></div><div><span>Method</span><code>{scenario === 'calldata' ? '0x095ea7b3' : '0x12345678'}</code></div><div><span>Recipient</span><code>{scenario === 'recipient' ? '0x3333…3333' : '0x2222…2222'}</code></div><div><span>Evidence</span><code>Synthetic, never operational</code></div></div>
    <div className="px-decision" data-allowed={result.allowed} role="status"><span>{result.allowed ? '○' : '⊘'}</span><div><strong>{result.allowed ? 'Synthetic checks passed' : 'Transaction denied'}</strong><p>{result.reasons.length ? result.reasons.join(', ') : 'The fixture passes local policy evaluation. This does not enable a real route.'}</p></div></div><p className="px-note">Runs Shipyard&apos;s actual local evaluator against invented test identities. No signing, network request or operational evidence. Qualified execution routes: {QUALIFIED_EXECUTION_ROUTES.length}.</p>
  </div>
}

export function GuardianArchitecture() {
  return <div className="px-security-architecture" role="img" aria-label="Guardian checks proposal identity, quote binding and policy before signing. Settlement is verified independently after submission."><div className="px-architecture-input">Unsigned proposal<span>account · recipient · calldata</span></div><svg viewBox="0 0 600 100" aria-hidden="true"><path d="M300 0V32H90V100M300 32V100M300 32H510V100" fill="none" stroke="currentColor" strokeWidth="1" /></svg><div className="px-architecture-checks"><div><b>01</b>Deployment identity<span>chain / genesis / runtime</span></div><div><b>02</b>Quote integrity<span>asset / value / expiry</span></div><div><b>03</b>Policy boundary<span>selector / emergency</span></div></div><div className="px-architecture-output">Explicit wallet review <span>→</span> Revalidate <span>→</span> Independent settlement</div><p>No route qualifies from a provider assertion alone.</p></div>
}
