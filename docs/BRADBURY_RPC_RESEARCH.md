# Bradbury RPC qualification research

Checked: 9 December 2026, approximately 15:29 to 15:35 UTC.

## Finding

Bradbury Phase 3 is live. Its settlement RPC and consensus deployment were verified.
A reachable, publicly documented Intelligent Contract node endpoint was not found
in the sources examined. That is a narrower finding than saying Bradbury is down.

The current enabled Shipyard release can proceed on the qualified hosted environments.
Bradbury's complete contract workflow still requires a node providing the relevant
`gen_*` methods. A working Ethereum endpoint does not establish that capability.

## Published endpoints and live tests

| Endpoint | Published role | Result |
| --- | --- | --- |
| `https://rpc.testnet-chain.genlayer.com` | Canonical settlement RPC in the current docs and SDK | HTTP 200; chain ID 4221 and expected genesis. `gen_call`, `gen_getContractSchema`, and `gen_syncing` return JSON-RPC -32601. |
| `https://rpc-genlayer-chain-testnet-cfn8m3xc6l.t.conduit.xyz/` | Bradbury Phase 3 wallet RPC in the Foundation Portal's public configuration | HTTP 200; same chain ID and genesis. The same three `gen_*` methods return -32601. |
| `https://rpc-bradbury.genlayer.com` | Older SDK-era examples, community guides, and historical issue reports | Local DNS lookup failed. Google Public DNS and Cloudflare DNS both returned status 3, NXDOMAIN. No signing was attempted. |
| `https://scan.bradbury.genlayer.com` | Current consensus explorer | Accessible and identifies its deployment as Bradbury Phase 3. Its public browser configuration and loaded scripts did not expose a qualified node RPC. |

These observations are time-specific. DNS and endpoint routing can change.
NXDOMAIN does not establish a permanent retirement announcement.

The successful genesis check returned:

```text
0x17d89764d4f4f963158fc4c5e8f2cb670c2837740b35f37081c12860c3df97e4
```

## Deployment identity verified on-chain

Read the following addresses through AddressManager
`0x0192C6C9482251790965B7136352B26234d81d79` at block `0xe1af6`.
Every address matched the installed GenLayer JS 2.2.0 Bradbury preset.

| Registry key | Resolved address |
| --- | --- |
| ConsensusMain | `0x0f4F0e05475723790E4a2ed0598370783C300926` |
| ConsensusData | `0x2247b85b7ca7fb1Fea990b4aFAB4328D9c597f28` |
| Staking | `0xcE16862EAf10B97A0619BeBb662991fb4a52e346` |
| FeeManager | `0x8E8B6194020dB1CbEf9C6c9dcFeE8FfF1e5E33c3` |
| RoundsStorage | `0xa6bdB728B82c23786D6e3CAfc0B97235490A64Fb` |
| Appeals | `0x10F2d70ABB8F588f96bEB1a02c99163EB75A2CF1` |

This establishes the observed consensus deployment. It does not establish GenVM
node synchronization, contract-call availability, or a successful funded workflow.

## What the official sources establish

- The [current network documentation](https://docs.genlayer.com/developers/networks.md)
  distinguishes the settlement RPC from an Intelligent Contract node RPC. For
  Bradbury's node, it refers readers to the Phase 3 release announcement or a
  qualified node instead of supplying a literal node URL.
- The [validator setup guide](https://docs.genlayer.com/validators/setup-guide.md)
  discusses the DNS cutover and an assigned provider endpoint supplied through
  `BRADBURY_RPC_URL`. It does not supply a usable public node URL in that instruction.
- The [Foundation Portal's live configuration](https://portal-admin.genlayer.foundation/api/v1/configuration)
  marks `bradbury3` live and the two earlier Bradbury deployments retired. Its
  published wallet endpoint is the Conduit URL tested above. Its consensus explorer
  configuration permits new Phase 3 records but disables deployment checking.
- The [protocol manifest](https://docs.genlayer.com/validators/bradbury.protocol-manifest.json)
  identifies the Phase 3 AddressManager and consensus contracts. It is deployment
  evidence, not a published GenVM RPC service.
- The [CLI release record](https://github.com/genlayerlabs/genlayer-cli/releases)
  identifies 0.40.3 as the current published release. Source in its npm archive
  imports the Bradbury preset from GenLayer JS rather than supplying a separate
  Intelligent Contract endpoint.
- The [SDK release record](https://github.com/genlayerlabs/genlayer-js/releases)
  identifies the Phase 3 migration in 2.1.0 and Clarke support in 2.2.0. The installed
  2.2.0 preset defaults to the canonical settlement RPC. The Python 0.19.2 preset
  was also inspected. A preset is not proof that all RPC methods are available.
- The [January Bradbury announcement](https://genlayer.com/blog/announcing-testnet-bradbury)
  does not supply the missing Phase 3 node URL. It predates the November migration.
- [CLI issue 425](https://github.com/genlayerlabs/genlayer-cli/issues/425)
  records an October gateway failure and a November retest reporting different
  behavior. Neither result overrides the December DNS observations.

## Research coverage and limitations

The investigation used 16 search queries covering official documentation, release
announcements, repositories, provider references, community guides, and indexed
social posts. It also inspected the complete official documentation text snapshot
(1,192,846 characters), live HTML and Markdown network pages, the Foundation Portal
configuration, the current explorer's public configuration and linked browser
chunks, SDK presets, and the published CLI package source.

One extracted/cached documentation response showed an older Phase 2 snapshot.
Direct HTTP retrieval of both canonical HTML and Markdown showed Phase 3. The
direct responses, manifest, SDK, and live chain checks were used for qualification.
Search snippets and cached copies were not treated as current deployment authority.

Unauthenticated GitHub REST release requests were rate-limited. Public release
pages and npm package source provided alternative evidence. Node repository and
release pages did not yield usable content in the retrievals. Private Discord
announcements and assigned provider endpoints were not accessible. The conclusion
is limited to the examined public sources; it does not prove that no private or
unindexed node exists.

## Shipyard disposition

1. Retain Bradbury Phase 3 identity, wallet chain information, faucet, explorer links,
   and historical records. Do not label the blockchain as shut down.
2. Keep complete new-contract workflows disabled until their node dependency can
   be qualified. Do not configure an L2-only URL as an Intelligent Contract node.
3. Continue application development and hosted qualification without that endpoint.
4. When a node becomes available, verify genesis, AddressManager and resolved
   contracts, GenVM sync, schema and call methods, fee behavior, and the complete
   deploy/read/write/recovery workflow before enabling it.
5. The concrete information needed from GenLayer or a provider is a Phase 3 node
   URL supporting `gen_call` and schema methods, its access/rate-limit terms,
   supported browser CORS behavior, and its expected AddressManager.

No transaction was signed or submitted during this research.
