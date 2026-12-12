export interface AIModel {
  id: string
  label: string
  tier: 'paid' | 'free'
  badge?: string
  contextWindow: number
  bestFor: string
}

// The configured model is allowlisted. Runtime availability and prices must be
// checked before a paid request. Add alternatives after separate evaluation.
export const AI_MODELS: AIModel[] = [
  {
    id: 'meta/muse-ember-1.1:free',
    label: 'Muse Ember 1.1',
    tier: 'free',
    badge: 'Preview',
    contextWindow: 1_048_576,
    bestFor: 'Experimental contract drafts with runtime schema checks; review and test every result'
  },
  {
    id: 'qwen/qwen3-coder',
    label: 'Qwen3 Coder',
    tier: 'paid',
    contextWindow: 262_144,
    bestFor: 'Contract drafts with explicit runtime validation status'
  }
]

export const DEFAULT_MODEL_ID =
  process.env.NEXT_PUBLIC_DEFAULT_AI_MODEL ?? 'meta/muse-ember-1.1:free'

export function getModel(id: string): AIModel | undefined {
  return AI_MODELS.find((m) => m.id === id)
}
