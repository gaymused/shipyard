import qualification from './template-qualification.json'
import { TEMPLATE_SOURCE_HASHES } from './template-sources.generated'

type ConstructorObservation = {
  network: string
  status: string
  transactionId: string
  address: string
  checkedAt: string
}
type MethodObservations = {
  network: string
  scope: string
  scenarios: Array<{
    id: string
    method: string
    successful: boolean
    transactionId: string
    address: string
    checkedAt: string
  }>
}
type Observation = {
  sourceHash: string
  runtimeSchema: Record<string, { status: string; checkedAt: string }>
  mockBehavior: string
  vmBehavior: string
  feeProfile: string
  feeEvidence?: {
    network: string
    checkedAt: string
    sourceSha256: string
    sourceKeccak: string
    finalizedObservations: number
    methods: string[]
    profileUrl: string
    scope: string
  }
  vmMethods?: MethodObservations
  vmMethodsByNetwork?: Record<string, MethodObservations>
  vmConstructor?: ConstructorObservation
  vmConstructors?: Record<string, ConstructorObservation>
}
export function templateStatus(id: string): (Observation & { evidenceStatus: 'historical' }) | null {
  const records = qualification.examples as Record<string, Observation>
  const entry = Object.hasOwn(records, id) ? records[id] : undefined
  // The legacy manifest lacks environment identity and expiry. Preserve it as
  // history; source equality alone must never promote it to current evidence.
  return entry?.sourceHash === TEMPLATE_SOURCE_HASHES[id]
    ? { ...entry, evidenceStatus: 'historical' as const }
    : null
}
