// Versioned manifests identify source compatibility. Every deployment still
// requires a successful schema check on its selected environment.
export const RUNNER_MANIFESTS = {
  'executor-0.4': {
    single: 'kzybg95x1gn21dw72m7hyg0maaap04n4nx55j9yt6fkdqxtz6bz0',
    multi: 'ys9w7shpvsdswe2fhrxh7agke954catkqb28cngq5924zw9bzx80',
    sdk: '2.2.0', consensus: '0.6', importStyle: 'import genlayer as gl', baseClass: 'gl.contract.Contract',
    source: 'https://sdk.genlayer.com/v0.6.0-rc18/executor/v0.4.0/python-sdk/available-runners.html',
    verifiedAt: '2026-12-09', singleFileSchemaVerifiedNetworks: ['studionet', 'studio-dev'], multiFileQualified: false,
    multiFileFixture: {
      checkedAt: '2026-12-10',
      schemaNetworks: ['studionet', 'studio-dev'],
      executionNetwork: 'studionet',
      sourceHash: '0x49e8fe89ad1beb5afca01854c210020eebe08044512696b70c9e60f5f1d6ccff',
      scope: 'One canonical package: constructor, local module import, view, write, exact on-chain bytes, and fee identity. General package behavior is not certified.',
    },
  },
  legacy: {
    single: '1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6',
    multi: '06zyvrlivjga0d5jlpdbprksc0pa6jmllxvp8s20hq1l512vh5yk',
    sdk: '2.2.0', consensus: '0.6', importStyle: 'from genlayer import *', baseClass: 'gl.Contract',
    source: 'Existing Shipyard templates; schema probe verified against both hosted environments.',
    verifiedAt: '2026-12-09', singleFileSchemaVerifiedNetworks: ['studionet', 'studio-dev'], multiFileQualified: false,
  },
} as const

// New authoring uses executor 0.4. Explicit legacy dependencies remain recognized
// for historical source without rewriting those bytes.
export const RUNNER_HASH = RUNNER_MANIFESTS['executor-0.4'].single
export const RUNNER_HASH_MULTI = RUNNER_MANIFESTS['executor-0.4'].multi
export const CURRENT_RUNNER_HASH = RUNNER_MANIFESTS['executor-0.4'].single
export const CONTRACT_HEADER = `# { "Depends": "py-genlayer:${RUNNER_HASH}" }`
export const DEPRECATED_FLOATING_TAGS = ['py-genlayer:test', 'py-genlayer:latest', 'py-genlayer:dev']
export const isKnownRunnerHash = (hash: string) => Object.values(RUNNER_MANIFESTS).some(manifest => manifest.single === hash || manifest.multi === hash)
