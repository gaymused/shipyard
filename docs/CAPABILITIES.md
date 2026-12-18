# Capability matrix

Reviewed 2026-12-18 against the local working tree and baseline
`594dce852be1c85e2167b1f6b75a30a16c4136fd`. This matrix is the current
capability statement. Earlier phase reports and deployment observations are
dated evidence, not assertions about this working tree being deployed.

## Evidence states

Implemented means code exists. Configured means required settings are supplied.
Enabled means policy permits the operation. Reachable means a bounded request
succeeded. Synchronized means the applicable node reported a sufficiently current
head. Identity verified means checked blockchain and deployment identities match
trusted expectations. Runtime qualified means exact scenarios passed against an
identified runtime. Independently reviewed means a separate reviewer examined
the stated scope. Deployed requires evidence tying a running artifact to its
revision. Unavailable means a required capability cannot currently be used.
Degraded means only part of its declared scope is available. Unknown is not pass.
Each dimension is independent. A read check never authorizes signing.

## Current capabilities

| Capability | Implemented | Enabled/configured | Qualification and deployment evidence |
| --- | --- | --- | --- |
| Existing deployment, reads, writes, review and recovery | Yes | Environment and service dependent | Existing test and qualification records are historical and scoped; see [runtime compatibility](GENLAYER_RUNTIME_COMPATIBILITY.md). Local changes are not deployed by this review. |
| Publishing, workspaces, saved items and private records | Yes | Signed sessions and configured storage required; legacy private ownership limited to EOAs | Current contract-wallet denial is containment, not complete chain-scoped ownership. Hosted private regression needs separate controlled qualification. |
| Public analytics | Yes | Intentionally public, subject to limits and dependencies | Client observations are not verified chain usage or unique people. See [usage definitions](USAGE_ANALYTICS.md). |
| Interactive record maintenance | Yes, local authorization candidate | Individually allowed EOA operator and exact action grants required; missing grants deny | Local regression and independent review are distinct from deployed authorization, Redis durability and database privilege qualification. No rollout occurred in this review. |
| Daily scheduled processing | Yes | Production source declares `10 0 * * *`; staging declares none | Source: `wrangler.jsonc` and `worker.ts`, checked 2026-12-16. Remote active schedule was not reverified. |
| Outbound webhook notifications | Yes, bounded outbox and dispatcher | Disabled pending delivery configuration and qualification; minute dispatch is not declared | Source: `wrangler.jsonc`, `lib/webhooks/config.ts`, checked 2026-12-16. Historical receiver tests do not establish continuous delivery. |
| AI contract generation | Yes | Provider, durable quotas and budget policy dependent | Schema validation and bounded repair exist. Generated tests are not executed by this flow. |
| Template qualification | Yes, historical observations | Exact source match required | Observations do not currently expire on every environment/runtime change. Independent security review and broad adversarial behavior remain unqualified. |
| Rewards | Read-only inspection only | Supporting deployment required | No claim signing, campaign, billing or payout workflow. See [reward scope](REWARDS_AND_CAMPAIGNS.md). |
| Networks product | Implemented locally at `/networks` | Fixed-endpoint read API requires durable quotas | Blockchain identity/freshness and exact balances implemented; independent genesis/provider/runtime qualification remains limited. No Mainnet execution or new testnet signing enabled. Browser and release qualification recorded separately. |
| Faucet directory | Implemented locally at `/faucet` | Eight external entries with network filtering | Foundation eligibility rechecked 2026-12-18, with 100 test GEN weekly, GitHub and balance conditions described. Disabled local ownership challenge, CAPTCHA, quota and restricted signer components exist. Actual claims, allocation, hosted durability and provider API integration remain unqualified. |
| Guardian and settlement | Local policy, versioned contract observation registry, unsigned adapter review, lifecycle reducer and bounded settlement journal | No qualified execution routes or live adapters; local status never grants signing | Independent source review and isolated tests on 2026-12-18 cover scoped emergency pauses, monotonic review revisions, observed upgrade invalidation, quote binding, original-reference recovery and supplied reorgs. New admission and settlement Lua scripts still require actual Redis qualification; local WSL startup is unavailable. Actual route safety, provider independence and settlement remain open. |
| Shipyard SDK | Private local read-only package | Offline tarball, network and product discovery including historical checkpoint references, explicit unavailable execution-module status interfaces, CLI example and credential-free browser transport | On 2026-12-18 the packaged client fetched both catalogs from a separate local origin and reported the expected HTTP 503 when durable quotas were unavailable. Compiled Worker preflight and input rejection passed. Checkpoint metadata validation and isolated package installation passed separately. Hosted browser access remains unverified. |
| Public product tools | Dedicated footer pages | Exact base-unit conversion, local payload digest and qualified route lookup | Tools run without wallet access. The qualified execution inventory is empty. |
| Managed faucet, bridge, cross-chain and interoperability execution | Partial local components only | New execution unavailable | An open Hyperlane registry proposal identifies a testnet route candidate. Read probes on 2026-12-18 matched router identities, sampled quotes and matched historical dispatch and destination transfer events in both directions. Base Sepolia block zero matched published configuration, OnFinality RPC and two explorers. The observed testnet Safe is 1-of-1. Independent GenLayer provider, production support terms, live Shipyard validation and recovery remain open. [Registry proposal](https://github.com/hyperlane-xyz/hyperlane-registry/pull/1820) · [Base execution genesis](https://github.com/base/base/blob/50957a5e5cf4a9523b4a394476b43ecfcae17f05/crates/common/genesis-json/res/sepolia_base.json) · [OnFinality](https://www.onfinality.io/en/networks/base-sepolia) |

## Environment scope

| Environment | Informational support | Blockchain/IC qualification | Execution policy |
| --- | --- | --- | --- |
| Studionet | Existing registry | Historical hosted scenarios; freshness and runtime scope apply | Existing workflows retain their guards; no new execution performed here |
| Studio-dev | Existing separate preview | Historical hosted scenarios; reset-sensitive | Preview only; no new execution performed here |
| Localnet | Existing registry | Depends on the user's running instance; browser checked | Existing local guards retained |
| Clarke | Existing separate consensus identity on shared chain 4221 | On 2026-12-18 an isolated deterministic deployment finalized with an accepted decision and successful VM return, followed by an exact-source finalized read. The separately reviewed state change finalized on 2026-12-18, with an inactive accepted consensus decision, successful VM return and exact finalized getter value `shipyard-clarke-written-v1`. Original-hash restart recovery passed with signing and sending denied. One finalized fee sample is described below. Upgrade authority and endpoint operator independence remain open. [Deployment receipt](https://scan.testnet-chain.genlayer.com/tx/0x64267054101ad4d992d87e828d55159f089de96ad81449cf5a2457a693d4cd50) | Public application signing gate remains closed. Isolated tests use the designated test-only account, separate permanent ledgers and reviewed spend caps. |
| Bradbury Phase 3 | Existing separate consensus identity on shared chain 4221 | On 2026-12-18 an isolated deterministic deployment received an accepted consensus decision and successful settlement receipt. A 2026-12-18 read-only recheck bound manager pointers at both latest and finalized blocks, verified an inactive accepted decision and successful VM return, and matched the owned finalized source, schema and value `shipyard-bradbury-probe-v1`. State-changing method, failure and broader fee scenarios remain unqualified. Historical code, schema, deterministic view and finalized receipt observations are retained separately. Upgrade authority, endpoint operator independence and broader lifecycle evidence remain open. [Deployment receipt](https://scan.testnet-chain.genlayer.com/tx/0xe6c7cf98357e95612f665ad068aca4ba126ea1530ae5f0f48917ba2c1c4a6a00) | Public application signing gate remains closed. The isolated test used a separately reviewed Bradbury identity, source, nonce, permanent ledger and spend cap. |
| Asimov | Historical registry identity retained | Historical compatibility only | New writes disabled |
| GenLayer Chain Mainnet | Official chain/token configuration, local information page and manual wallet metadata | On 2026-12-18 two separate Ethereum RPCs corroborated the rollup confirmation's L2 block hash and send root. The local reader now requires that checkpoint along with the observed genesis. The endpoint returned a fresh block and exact balance in a live local check. A separate positive account membership/balance proof passed against that historical checkpoint, with wrong-root, corrupt-proof and wrong-key rejection. Independent block-zero derivation and latest-state proof remain open. [Ethereum confirmation](https://eth.blockscout.com/tx/0x26328f7a6332b65194e7428f13c689db9877b7891038cbbfdf8a5d63fd7c23d8) | Deployment, write, transfer, bridge, approval and signing prohibited in this program |

Clarke and Bradbury are explicitly selectable in the deployment workspace and in unbound contract views. Contract reads require a configured deployment-specific node, checked genesis, AddressManager and sync status. The shared settlement endpoint does not substitute for a contract node. Deployment, contract writes, live fee review and recovery actions remain disabled for both deployments.

On 2026-12-18 two Ethereum Sepolia providers agreed on a finalized confirmation for shared chain 4221. The L2 header's reconstructed hash and send root matched the confirmation. The local blockchain reader requires this checkpoint and the expected genesis. At historical block `0x111597`, Merkle proofs authenticated the AddressManager, consensus proxy, implementation and proxy-admin bytecode for Clarke and Bradbury. The consensus proxies' EIP-1967 implementation and admin slots also matched. A bounded 2026-12-18 current read matched the four proxy-admin runtimes to authenticated historical baselines; owner getters and storage agreed on one empty-code address. Governance identity, custody, policy and independent L2 operators remain unverified. The explorer corroborated the block-zero hash. Current balances remain endpoint observations. [Ethereum Sepolia confirmation](https://sepolia.etherscan.io/tx/0x7abe48bbf8cb237fe44c45fae4f5fbfc2e2f801e4c339066169ad93e6c7b7b58) · [Testnet block zero](https://scan.testnet-chain.genlayer.com/block/0) · [Validator guide](https://docs.genlayer.com/validators/setup-guide)

An SDK 2.2.0 fee sample on 2026-12-18 resolved each deployment's expected FeeManager and ConsensusMain at one pinned shared-chain block. One appeal and one rotation per round, with zero message fees, gave `0.005000000000033329 GEN` of protocol deposit for each environment. A separate actual deterministic Clarke deployment with no appeal allocation deposited `1000000000002588` atomic GEN. Canonical finalized receipt events showed a refund of `997518310001294`, leaving `2481690001294` non-refunded. Submission gas cost `29170260000000` atomic GEN. Distribution events leave 194 atomic GEN unexplained. This is one source-specific provider observation, not a trusted general fee profile or fully reconciled accounting. Broader fee, appeal and recovery scenarios remain unqualified. [Fee profiling documentation](https://docs.genlayer.com/developers/decentralized-applications/fee-profiling-and-estimation)

## Maintenance

Update this matrix with dated, scoped evidence when an implementation, setting,
qualification or deployment changes. Preserve historical source, runtime and
deployment identities. Do not turn missing evidence into a passing state.
Sensitive security evidence stays in locally ignored engineering records.
