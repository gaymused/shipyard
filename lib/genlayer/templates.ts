import type { ContractTemplate, TemplateCategory, TemplateDifficulty } from '@/types'
import { TEMPLATE_SOURCES } from './template-sources.generated'

// ─── Templates ────────────────────────────────────────────────────────────────

export const TEMPLATES: ContractTemplate[] = [
  // ── 1. Hello World ─────────────────────────────────────────────────────────
  {
    id: 'hello-world',
    name: 'Hello World',
    description:
      'The simplest possible Intelligent Contract. Stores and retrieves a greeting string.',
    category: 'example',
    difficulty: 'beginner',
    tags: ['starter', 'string', 'read', 'write'],
    source: TEMPLATE_SOURCES['hello-world']
  },

  // ── 2. Simple Counter ───────────────────────────────────────────────────────
  {
    id: 'simple-counter',
    name: 'Simple Counter',
    description:
      'Increment, decrement, and reset a counter. The most minimal stateful contract with no LLM.',
    category: 'example',
    difficulty: 'beginner',
    tags: ['starter', 'state', 'counter', 'no-llm'],
    source: TEMPLATE_SOURCES['simple-counter']
  },

  // ── 3. Key-Value Store ──────────────────────────────────────────────────────
  {
    id: 'key-value-store',
    name: 'Key-Value Store',
    description: 'A simple on-chain key-value store. Set and get arbitrary string values by key.',
    category: 'utility',
    difficulty: 'beginner',
    tags: ['storage', 'map', 'no-llm', 'utility'],
    source: TEMPLATE_SOURCES['key-value-store']
  },

  // ── 4. Wizard of Coin ───────────────────────────────────────────────────────
  {
    id: 'wizard-of-coin',
    name: 'Wizard of Coin',
    description:
      'An LLM-powered wizard who guards a magical coin and decides whether to give it away based on how you ask.',
    category: 'example',
    difficulty: 'intermediate',
    tags: ['llm', 'gl.nondet', 'decision', 'game', 'official-example'],
    source: TEMPLATE_SOURCES['wizard-of-coin']
  },

  // ── 5. Content Oracle ───────────────────────────────────────────────────────
  {
    id: 'content-oracle',
    name: 'Content Oracle',
    description:
      'Fetches a webpage and uses LLM inference to answer a question about its content. Runtime compatibility and behavior must be checked before use.',
    category: 'oracle',
    difficulty: 'intermediate',
    tags: ['llm', 'gl.nondet', 'web-fetch', 'oracle', 'eq_principle'],
    source: TEMPLATE_SOURCES['content-oracle']
  },

  // ── 6. Prediction Market ────────────────────────────────────────────────────
  {
    id: 'prediction-market',
    name: 'Prediction Market',
    description:
      'A prediction market that uses LLM inference and web data to resolve YES/NO outcomes.',
    category: 'defi',
    difficulty: 'advanced',
    tags: ['llm', 'prediction', 'market', 'defi', 'gl.nondet', 'eq_principle'],
    source: TEMPLATE_SOURCES['prediction-market']
  },

  // ── 7. Simple DAO ───────────────────────────────────────────────────────────
  {
    id: 'simple-dao',
    name: 'Simple DAO',
    description:
      'A minimal DAO where members vote FOR or AGAINST a proposal. No LLM: pure on-chain governance logic.',
    category: 'governance',
    difficulty: 'intermediate',
    tags: ['dao', 'governance', 'voting', 'no-llm'],
    source: TEMPLATE_SOURCES['simple-dao']
  },

  // ── 8. Escrow with Arbiter ──────────────────────────────────────────────────
  {
    id: 'escrow',
    name: 'Dispute Decision Ledger',
    description:
      'A buyer, seller, and authorized arbiter record a dispute decision. This bookkeeping example holds no deposits and transfers no funds.',
    category: 'defi',
    difficulty: 'advanced',
    tags: ['escrow', 'defi', 'dispute', 'llm', 'gl.nondet', 'eq_principle'],
    source: TEMPLATE_SOURCES['escrow']
  },

  // ── 9. Web Data Aggregator ──────────────────────────────────────────────────
  {
    id: 'web-data-aggregator',
    name: 'Web Data Aggregator',
    description:
      'Aggregates data from two URLs and synthesizes a summary on a given topic using LLM.',
    category: 'utility',
    difficulty: 'intermediate',
    tags: ['llm', 'gl.nondet', 'web-fetch', 'aggregator', 'eq_principle'],
    source: TEMPLATE_SOURCES['web-data-aggregator']
  },

  // ── 10. Token Price Tracker ─────────────────────────────────────────────────
  {
    id: 'token-price-tracker',
    name: 'Token Price Tracker',
    description:
      'Fetches the current price of a token from a public webpage and stores it on-chain with consensus.',
    category: 'oracle',
    difficulty: 'intermediate',
    tags: ['oracle', 'price', 'gl.nondet', 'web-fetch', 'eq_principle', 'defi'],
    source: TEMPLATE_SOURCES['token-price-tracker']
  },

  // ── 11. AI Fact Checker ─────────────────────────────────────────────────────
  {
    id: 'ai-fact-checker',
    name: 'AI Fact Checker',
    description:
      'Submit a claim and a source URL. The LLM reads the source and verifies whether the claim is TRUE, FALSE, or UNVERIFIABLE.',
    category: 'oracle',
    difficulty: 'advanced',
    tags: ['llm', 'gl.nondet', 'fact-check', 'oracle', 'eq_principle', 'verification'],
    source: TEMPLATE_SOURCES['ai-fact-checker']
  },

  // ── 12. Crowdfunding ────────────────────────────────────────────────────────
  {
    id: 'crowdfunding',
    name: 'Campaign Pledge Ledger',
    description:
      'Records bounded pledges toward a campaign goal. The owner closes the ledger manually. It has no deadline, deposits, withdrawals, or token transfers.',
    category: 'defi',
    difficulty: 'intermediate',
    tags: ['crowdfunding', 'defi', 'no-llm', 'contributions', 'state'],
    source: TEMPLATE_SOURCES['crowdfunding']
  },

  // ── 13. Sports Bet Resolver ─────────────────────────────────────────────────
  {
    id: 'sports-bet-resolver',
    name: 'Sports Bet Resolver',
    description:
      'Place bets on sports match outcomes. The LLM reads a results page to resolve bets and award points. Inspired by the official GenLayer football bets example.',
    category: 'defi',
    difficulty: 'advanced',
    tags: ['llm', 'gl.nondet', 'sports', 'betting', 'eq_principle', 'official-example'],
    source: TEMPLATE_SOURCES['sports-bet-resolver']
  },

  // ── 14. GitHub Profile Vault ────────────────────────────────────────────────
  {
    id: 'github-profile-vault',
    name: 'GitHub Profile Vault',
    description:
      'Summarizes a validated public GitHub user record. Stores one bounded summary per username without inventing unavailable repository or language data.',
    category: 'utility',
    difficulty: 'intermediate',
    tags: ['llm', 'gl.nondet', 'github', 'profiles', 'eq_principle', 'official-example'],
    source: TEMPLATE_SOURCES['github-profile-vault']
  },

  // ── 15. Evolving Story ──────────────────────────────────────────────────────
  {
    id: 'evolving-story',
    name: 'Evolving Story',
    description:
      'A living narrative contract. Each write call uses LLM to add a new chapter that builds on all previous chapters. This bounded demonstration stores at most 20 generated chapters and uses recent chapters as context.',
    category: 'utility',
    difficulty: 'advanced',
    tags: ['llm', 'gl.nondet', 'living-contract', 'evolving', 'eq_principle', 'creative'],
    source: TEMPLATE_SOURCES['evolving-story']
  },

  // ── 16. Digital Pet ─────────────────────────────────────────────────────────
  {
    id: 'digital-pet',
    name: 'Digital Pet',
    description:
      'A living creature on-chain. Feed it, play with it, and let it rest. Its mood and personality evolve with each interaction via LLM responses. Stats change only through explicit interactions; there is no elapsed-time decay.',
    category: 'example',
    difficulty: 'intermediate',
    tags: ['llm', 'gl.nondet', 'living-contract', 'evolving', 'game', 'eq_principle', 'pet'],
    source: TEMPLATE_SOURCES['digital-pet']
  },

  // ── 17. Self-Updating Knowledge Base ───────────────────────────────────────
  {
    id: 'self-updating-knowledge-base',
    name: 'Self-Updating Knowledge Base',
    description:
      'A living knowledge contract that ingests web pages, summarises them with LLM, and merges the knowledge into a growing on-chain summary. Each update regenerates its own understanding: like a learning organism.',
    category: 'utility',
    difficulty: 'advanced',
    tags: [
      'llm',
      'gl.nondet',
      'living-contract',
      'evolving',
      'knowledge',
      'eq_principle',
      'self-updating'
    ],
    source: TEMPLATE_SOURCES['self-updating-knowledge-base']
  },

  // ── 18. Adaptive Persona ────────────────────────────────────────────────────
  {
    id: 'adaptive-persona',
    name: 'Adaptive Persona',
    description:
      'A contract with a living AI personality that evolves through conversations. Its character traits, opinions, and memories grow with each interaction: a digital being that changes over time.',
    category: 'utility',
    difficulty: 'advanced',
    tags: [
      'llm',
      'gl.nondet',
      'living-contract',
      'evolving',
      'persona',
      'eq_principle',
      'ai-character'
    ],
    source: TEMPLATE_SOURCES['adaptive-persona']
  },

  // ── 19. On-Chain Debate Arena ───────────────────────────────────────────────
  {
    id: 'debate-arena',
    name: 'On-Chain Debate Arena',
    description:
      'Two sides debate a topic. The LLM generates arguments for each side and then judges the debate, declaring a winner based on argument quality.',
    category: 'governance',
    difficulty: 'advanced',
    tags: ['llm', 'gl.nondet', 'debate', 'governance', 'eq_principle', 'creative'],
    source: TEMPLATE_SOURCES['debate-arena']
  },

  // ── 20. Living Constitution ─────────────────────────────────────────────────
  {
    id: 'living-constitution',
    name: 'Living Constitution',
    description:
      'An owner-administered demonstration of model-assisted document amendments, with bounded text and an amendment log. It implements no member voting or treasury authority.',
    category: 'governance',
    difficulty: 'advanced',
    tags: [
      'llm',
      'gl.nondet',
      'living-contract',
      'evolving',
      'governance',
      'eq_principle',
      'constitution',
      'self-amending'
    ],
    source: TEMPLATE_SOURCES['living-constitution']
  }
]

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function getTemplateById(id: string): ContractTemplate | undefined {
  return TEMPLATES.find((t) => t.id === id)
}

export function getTemplatesByCategory(category: TemplateCategory): ContractTemplate[] {
  return TEMPLATES.filter((t) => t.category === category)
}

export function getTemplatesByDifficulty(difficulty: TemplateDifficulty): ContractTemplate[] {
  return TEMPLATES.filter((t) => t.difficulty === difficulty)
}
