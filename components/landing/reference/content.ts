import { PUBLIC_PRODUCTS } from '@/lib/product-pages'
export const LANDING = {
  brand: 'SHIPYARD',
  nav: [
    { id: 'capabilities', num: '01', label: 'CAPABILITIES' },
    { id: 'research', num: '02', label: 'INSIDE SHIPYARD' },
    { id: 'access', num: '03', label: 'GET STARTED' },
  ],
  navCta: 'OPEN SHIPYARD',
  menuFoot: 'SHIPYARD · APPLICATIONS ON GENLAYER',
  hero: {
    eyebrow: 'SHIPYARD · BUILT FOR GENLAYER · YOUR WALLET, YOUR DECISIONS',
    lineA: 'Intelligence,',
    lineB: 'put to work.',
    sub: 'Discover Intelligent Contracts. Turn an idea into a deployment. <strong>Review the cost, sign with your wallet, and follow the outcome.</strong>',
    primary: 'OPEN SHIPYARD ↗',
    secondary: 'EXPLORE THE WORK ↓',
    fig: 'FIG. 00: THE FIELD, LIVE · AN INTERACTIVE VISUAL STUDY',
  },
  ticker: [
    'INTELLIGENT CONTRACTS',
    'YOUR WALLET',
    'REVIEWED FEES',
    'RUNTIME SCHEMAS',
    'EXECUTION OUTCOMES',
    'RECOVERABLE TRANSACTIONS',
    'BUILT ON GENLAYER',
  ],
  capabilities: {
    index: '01 / CAPABILITIES',
    titleA: 'From idea',
    titleB: 'to action.',
    blurb:
      'Discover applications, prepare a contract, and follow its execution. Each workflow keeps the source, environment, and next action in view.',
    rows: [
      {
        num: '01',
        name: 'DISCOVER',
        tag: 'Find your starting point',
        desc: 'Explore recorded contracts, inspect their source, and start with an example.',
        detail:
          'Browse the Shipyard registry or use an example as a starting point. The registry covers contracts recorded through Shipyard. It is not a complete index of GenLayer.',
        specs: ['CONTRACT REGISTRY', 'SOURCE INSPECTION', 'EXAMPLE LIBRARY'],
        preview: 'perceive',
        mode: 2,
        preset: 'perceive',
        href: '/registry',
        action: 'Discover contracts',
      },
      {
        num: '02',
        name: 'BUILD',
        tag: 'Bring an idea onchain',
        desc: 'Write, upload, or generate a contract and check its runtime schema.',
        detail:
          'Prepare Python source and constructor arguments, then check the schema against the selected environment. A schema check is a compatibility check, not a security audit or a test of every execution path.',
        specs: ['PYTHON CONTRACTS', 'RUNTIME SCHEMAS', 'WALLET SIGNING'],
        preview: 'reason',
        mode: 0,
        preset: 'reason',
        href: '/deploy',
        action: 'Build a contract',
      },
      {
        num: '03',
        name: 'INTERACT',
        tag: 'Use a deployed contract',
        desc: 'Read contract methods and review the cost before submitting a write.',
        detail:
          'Open a deployed contract, inspect its public methods, and provide the required arguments. Transferred GEN and the protocol fee budget are separate. Signing happens in your connected wallet.',
        specs: ['PUBLIC METHODS', 'FEE REVIEW', 'TYPED ARGUMENTS'],
        preview: 'generate',
        mode: 3,
        preset: 'generate',
        href: '#access',
        action: 'Open a contract',
      },
      {
        num: '04',
        name: 'FOLLOW',
        tag: 'Know what happened',
        desc: 'Track execution and finality. Keep a submitted transaction available for recovery.',
        detail:
          'A submission is not a completed action. Shipyard distinguishes execution, decisions, and finalization, and retains pending identities in this browser. Clearing site storage removes browser recovery records.',
        specs: ['EXECUTION STATUS', 'FINALIZATION', 'BROWSER RECOVERY'],
        preview: 'align',
        mode: 1,
        preset: 'align',
        href: '/history',
        action: 'View transactions',
      },
    ],
  },
  research: {
    index: '02 / INSIDE SHIPYARD',
    titleA: 'Know what',
    titleB: 'you sign.',
    blurb:
      'The details behind an application action should be available when you need them. Start with these guides to costs, environments, and outcomes.',
    stats: [
      ['SIGNING', 'Your wallet'],
      ['COSTS', 'Reviewed'],
      ['OUTCOMES', 'Tracked'],
    ],
    entries: [
      {
        key: 'fees',
        meta: 'GUIDE / PROTOCOL FEES',
        badge: 'START HERE',
        title: 'A budget, <em>before</em> a signature.',
        authors: 'COSTS AND ALLOCATIONS',
        tags: ['FEES', 'REVIEW', 'PROFILES'],
        abstract:
          'Protocol fee deposits fund execution. They are separate from GEN transferred to a contract and from wallet gas. Network defaults are not measurements of an arbitrary contract. A measured profile supplies allocations; the current network policy supplies prices.',
        bibtex:
          'https://docs.genlayer.com/developers/decentralized-applications/fee-profiling-and-estimation',
      },
      {
        key: 'networks',
        meta: 'GUIDE / ENVIRONMENTS',
        badge: '',
        title: 'One chain ID. <em>Different</em> deployments.',
        authors: 'NETWORK IDENTITY',
        tags: ['STUDIONET', 'PREVIEWS', 'IDENTITY'],
        abstract:
          'Studionet and Studio-dev have separate chain IDs and state. Clarke and Bradbury share wallet chain ID 4221 but use different consensus deployments. A reachable settlement RPC does not establish Intelligent Contract call availability.',
        bibtex: 'https://docs.genlayer.com/developers/networks.md',
      },
      {
        key: 'outcomes',
        meta: 'GUIDE / TRANSACTIONS',
        badge: '',
        title: 'Submitted is <em>the beginning.</em>',
        authors: 'EXECUTION AND FINALITY',
        tags: ['STATUS', 'FINALITY', 'RECOVERY'],
        abstract:
          'Keep the returned transaction identity. An interrupted read leaves an unresolved outcome, not proof of failure. Resume tracking rather than submitting the same action again. Successful execution and finalization are both required before Shipyard marks an action complete.',
        bibtex: 'https://docs.genlayer.com/developers/consensus-v06-migration',
      },
      {
        key: 'runtime',
        meta: 'REFERENCE / CONTRACT RUNTIMES',
        badge: '',
        archive: true,
        title: 'Source and runtime, <em>together.</em>',
        authors: 'COMPATIBILITY',
        tags: ['PYTHON', 'RUNNERS'],
        abstract:
          'Use a runner that matches the source syntax and check the schema on the target environment. A known runner hash alone does not certify a template or generated contract.',
        bibtex:
          'https://sdk.genlayer.com/v0.6.0-rc18/executor/v0.4.0/python-sdk/available-runners.html',
      },
    ],
  },
  cta: {
    index: '03 / GET STARTED',
    titleA: 'Put it',
    titleB: 'to work.',
    body: 'Open a deployed contract or explore what is already recorded in Shipyard. You can inspect public methods before connecting a wallet.',
    cardLabel: '▚ OPEN A CONTRACT',
    submit: 'OPEN CONTRACT →',
    note: 'PUBLIC READS FIRST. WALLET REVIEW BEFORE WRITES.',
  },
  footer: {
    about:
      'Discover, build, and interact with GenLayer Intelligent Contracts. Review what an action costs and follow its outcome.',
    columns: [
      { title: 'PRODUCTS', links: PUBLIC_PRODUCTS.map(product => ({ label: product.label, href: product.path })) },
      {
        title: 'RESOURCES',
        links: [
          { label: 'Help and documentation', href: '/help' },
          { label: 'Environment status', href: '/status' },
          { label: 'Journal', href: '/blog' },
        ],
      },
      {
        title: 'CONNECT',
        links: [
          { label: 'Source code', href: 'https://github.com/gaymused/shipyard' },
          { label: 'Report an issue', href: 'https://github.com/gaymused/shipyard/issues' },
          { label: 'Agent integration', href: '/skills' },
        ],
      },
    ],
    status: 'BUILT ON GENLAYER',
    colophon:
      'Shipyard helps you understand an action before you approve it. Your wallet controls signatures. Public records show their source and environment, and unresolved outcomes remain visible.',
    legal: ['© 2026 SHIPYARD', 'YOUR WALLET. REVIEWED ACTIONS.'],
    top: 'BACK TO TOP ↑',
  },
}

export type LandingContent = typeof LANDING
