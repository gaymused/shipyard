# Capability matrix

Reviewed 2026-12-20 against the local working tree and baseline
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

## Current qualification delta, 2026-12-20

The original acceptance matrix remains 28 passed, 15 blocked and zero failed.
The controlled faucet payout is complete within its original isolated scope.
Public faucet hosting and execution are separately unqualified. The default
entitlement remains one complete 50 GEN payout per eligible account and wallet
every rolling 168 hours; the separate configurable global daily quota remains
50 GEN. No new transaction is authorized by implementation or test results.

| Capability | Implemented | Configured and enabled | Current evidence and limits |
| --- | --- | --- | --- |
| Faucet ownership interface | Local engineering and source-review branch | Explicit-click wallet panel; hosted OAuth and Turnstile prerequisites unavailable in the inspected staging configuration | Exact message binding, identity-change invalidation and server enforcement reviewed. Live browser, callback and CAPTCHA qualification remain open. |
| Public admission, reservation and signing preparation | Local engineering and source-review branch | Internal preparation only; public payouts disabled | Synthetic isolated Redis concurrency, one-use admission, original-hash retention and recovery passed. Synthetic provider and chain observations are not live payout evidence. |
| Checkpoint-backed native claim verification | Isolated reviewed implementation; source-review candidate a49f0503775ede5b06be3337bec18547a30cda39 | Inactive internal verifier; no public route, signer or automatic RPC acquisition | Twenty-two focused tests and historical-packet verification passed. Fresh trusted checkpoint acquisition, governance policy, identity invalidation and hosted integration remain unqualified. Existing two-operator reader is unchanged. |
| Checkpoint acquisition | Isolated reviewed implementation; source-review candidate 19329cf37f9bf6925805093d80c7cf04f8bdec21 | Internal observed candidates only; no trusted-policy installation or execution activation | Twenty-six focused cases include real Guardian composition. Clean CI passed 913 tests with 79 skipped and zero vulnerabilities. Strict live provider identity access, accepted governance and durable reference controls remain separate gates. |
| Clarke and Bradbury SDK compatibility | Existing deployment-bound routing retained | Fixed reviewed contract reads available; general execution disabled | Isolated SDK 2.2.0/2.2.1 exact source/schema/getter comparisons passed. No dependency upgrade or Transaction Kit adoption. Endpoint publication and synchronization do not authenticate runtime or authorize signing. |
| Public faucet claim integration | HTTP boundary and server-side operation composition implemented locally | Public route remains unavailable; qualified hosted signer/reader binding and funding are absent | Request-ID-only admission, original-hash recovery and separate lifetime allocation tests passed. Manual Turnstile dashboard configuration requires no management token. [Configuration](FAUCET_STAGING_SETUP.md) and [condition classification](FAUCET_INTEGRATION_STATUS.md). |
| Hyperlane protocol settlement verification | Pure server-only verifier integrated with existing settlement observation types | No route or execution activation | Exact source dispatch, packed message, destination receipt and asset credit are checked from two prequalified reader observations. Runtime, ancestry and authority qualification remain external prerequisites. [Route decision](BRIDGE_EXECUTION_DECISION.md). |
| Bridge alternatives | Existing local adapters and Guardian retained | Zero independently eligible execution providers | Current official registry discovery provides no accepted alternative. Proposed routes, quotes and local simulations do not qualify authority, transfers or settlement. |
| Product and release candidate | Eight compiled product routes and immutable local production artifact verified | Existing production unchanged; release on hold | Server rendering, builds, packaging and local denial checks passed. Browser interaction, hosted authorization, tenant isolation, provider restore and owner-overlay disposition remain separate gates. |

Clean source-review candidate 9a742c51ce0dc836cf7d77c410bd045479fd81d7 passed
GitHub qualification run 50653326142 with 864 tests passed, 79 skipped and zero
dependency vulnerabilities. The newer inactive-reader candidate
a49f0503775ede5b06be3337bec18547a30cda39 passed manual build-only run
50663959161: 886 tests passed, 79 skipped, zero dependency vulnerabilities,
lint, TypeScript, optimized Next build, staging Worker build and packaging dry
run. This is source qualification only.
The acquisition and refreshed read-only testnet checkpoint candidate
19329cf37f9bf6925805093d80c7cf04f8bdec21 subsequently passed run 50686588331:
913 tests passed, 79 skipped, zero vulnerabilities and the same full check,
build and staging-packaging scope. The old testnet checkpoint is retained as
historical evidence; Mainnet and all execution restrictions are unchanged.
The owner-overlay checkout, clean review branch and immutable production build
are different source artifacts. No local test result establishes deployment.

The dated sections below retain historical observations. Their earlier counts,
default policies and infrastructure proposals do not override this current delta
or the subsequently corrected distribution policy.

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
| Faucet directory | Implemented locally at `/faucet` | Eight external entries with network filtering | Foundation eligibility rechecked 2026-12-18, with 100 test GEN weekly, GitHub and balance conditions described. Disabled local ownership challenge, CAPTCHA, quota and restricted signer components exist. An owner-funded isolated testnet canary on 2026-12-20 finalized and reconciled after a durable journal restart, with exact recipient/treasury accounting and verified duplicate, cooldown and quota denial. Temporary hosted synthetic journal and admission tests passed. Public managed claims, hosted restore and provider API integration remain unavailable. |
| Guardian and settlement | Local policy, versioned contract observation registry, unsigned adapter review, lifecycle reducer and bounded settlement journal | No qualified execution routes or live adapters; local status never grants signing | Independent source review and isolated tests on 2026-12-18 cover scoped emergency pauses, monotonic review revisions, observed upgrade invalidation, quote binding, original-reference recovery and supplied reorgs. Actual isolated Redis 6 Lua concurrency and AOF crash/restart checks passed for maintenance, managed faucet reservation and admission, message inbox and settlement journal on 2026-12-18. Hosted durability, permissions and rollback remain open. Actual route safety, provider independence and settlement remain open. |
| Shipyard SDK | Private local read-only package | Offline tarball, network and product discovery including historical checkpoint references, explicit unavailable execution-module status interfaces, CLI example and credential-free browser transport | On 2026-12-18 the packaged client fetched both catalogs from a separate local origin and reported the expected HTTP 503 when durable quotas were unavailable. Compiled Worker preflight and input rejection passed. Checkpoint metadata validation and isolated package installation passed separately. Hosted browser access remains unverified. |
| Public product tools | Dedicated footer pages | Exact base-unit conversion, local payload digest and qualified route lookup | Tools run without wallet access. The qualified execution inventory is empty. |
| Managed faucet, bridge, cross-chain and interoperability execution | Isolated faucet canary submitted; other execution components local only | Public execution unavailable | An open Hyperlane registry proposal identifies a testnet route candidate. Read probes on 2026-12-18 matched router identities, sampled quotes and matched historical dispatch and destination transfer events in both directions. Base Sepolia block zero matched published configuration, OnFinality RPC and two explorers. The observed testnet Safe is 1-of-1. Independent GenLayer provider, production support terms, live Shipyard validation and recovery remain open. [Registry proposal](https://github.com/hyperlane-xyz/hyperlane-registry/pull/1820) · [Base execution genesis](https://github.com/base/base/blob/50957a5e5cf4a9523b4a394476b43ecfcae17f05/crates/common/genesis-json/res/sepolia_base.json) · [OnFinality](https://www.onfinality.io/en/networks/base-sepolia) |

## Environment scope

| Environment | Informational support | Blockchain/IC qualification | Execution policy |
| --- | --- | --- | --- |
| Studionet | Existing registry | Historical hosted scenarios; freshness and runtime scope apply | Existing workflows retain their guards; no new execution performed here |
| Studio-dev | Existing separate preview | Historical hosted scenarios; reset-sensitive | Preview only; no new execution performed here |
| Localnet | Existing registry | Depends on the user's running instance; browser checked | Existing local guards retained |
| Clarke | Existing separate consensus identity on shared chain 4221 | On 2026-12-18 an isolated deterministic deployment finalized with an accepted decision and successful VM return, followed by an exact-source finalized read. The separately reviewed state change finalized on 2026-12-18, with an inactive accepted consensus decision, successful VM return and exact finalized getter value `shipyard-clarke-written-v1`. Original-hash restart recovery passed with signing and sending denied. One finalized fee sample is described below. Upgrade authority and endpoint operator independence remain open. [Deployment receipt](https://scan.testnet-chain.genlayer.com/tx/0x64267054101ad4d992d87e828d55159f089de96ad81449cf5a2457a693d4cd50) | Public application signing gate remains closed. Isolated tests use the designated test-only account, separate permanent ledgers and reviewed spend caps. |
| Bradbury Phase 3 | Existing separate consensus identity on shared chain 4221 | On 2026-12-18 an isolated deterministic deployment received an accepted consensus decision and successful settlement receipt. A 2026-12-18 read-only recheck bound manager pointers at both latest and finalized blocks, verified an inactive accepted decision and successful VM return, and matched the owned finalized source, schema and value `shipyard-bradbury-probe-v1`. State-changing method, failure and broader fee scenarios remain unqualified. Historical code, schema, deterministic view and finalized receipt observations are retained separately. Upgrade authority, endpoint operator independence and broader lifecycle evidence remain open. [Deployment receipt](https://scan.testnet-chain.genlayer.com/tx/0xe6c7cf98357e95612f665ad068aca4ba126ea1530ae5f0f48917ba2c1c4a6a00) | Public application signing gate remains closed. The isolated test used a separately reviewed Bradbury identity, source, nonce, permanent ledger and spend cap. |
| Asimov | Historical registry identity retained | Historical compatibility only | New writes disabled |
| GenLayer Chain Mainnet | Official chain/token configuration, local information page and manual wallet metadata | On 2026-12-20 two Ethereum providers matched finalized rollup creation and confirmation evidence for historical L2 block `0xc0f7`. Independent review reconstructed its header and verified an account balance proof. The local reader now requires the reconstructed checkpoint hash, send root and observed genesis before latest balance reads. Latest balances remain RPC observations. Independent block-zero derivation, latest-state proof and current governance qualification remain open. [Ethereum confirmation](https://etherscan.io/tx/0x8b56a5372aee575e55dd02bae610c0b91fa16af5422c0403b12328c0a51d09f6) | Deployment, write, transfer, bridge, approval and signing prohibited in this program |

Clarke and Bradbury are explicitly selectable in the deployment workspace and in unbound contract views. Contract reads require a configured deployment-specific node, checked genesis, AddressManager and sync status. The shared settlement endpoint does not substitute for a contract node. Deployment, contract writes, live fee review and recovery actions remain disabled for both deployments. Local submission and recovery coordinators recheck selected identity and client fingerprints before wallet handoff; sibling deployment evidence and receipt targets are rejected.

On 2026-12-18 two Ethereum Sepolia providers agreed on a finalized confirmation for shared chain 4221. The L2 header's reconstructed hash and send root matched the confirmation. The local blockchain reader requires this checkpoint and the expected genesis. At historical block `0x111597`, Merkle proofs authenticated the AddressManager, consensus proxy, implementation and proxy-admin bytecode for Clarke and Bradbury. The consensus proxies' EIP-1967 implementation and admin slots also matched. A bounded 2026-12-18 current read matched the four proxy-admin runtimes to authenticated historical baselines; owner getters and storage agreed on one empty-code address. Governance identity, custody, policy and independent L2 operators remain unverified. The explorer corroborated the block-zero hash. Current balances remain endpoint observations. [Ethereum Sepolia confirmation](https://sepolia.etherscan.io/tx/0x7abe48bbf8cb237fe44c45fae4f5fbfc2e2f801e4c339066169ad93e6c7b7b58) · [Testnet block zero](https://scan.testnet-chain.genlayer.com/block/0) · [Validator guide](https://docs.genlayer.com/validators/setup-guide)

An SDK 2.2.0 fee sample on 2026-12-18 resolved each deployment's expected FeeManager and ConsensusMain at one pinned shared-chain block. One appeal and one rotation per round, with zero message fees, gave `0.005000000000033329 GEN` of protocol deposit for each environment. A separate actual deterministic Clarke deployment with no appeal allocation deposited `1000000000002588` atomic GEN. Canonical finalized receipt events showed a refund of `997518310001294`, leaving `2481690001294` non-refunded. Submission gas cost `29170260000000` atomic GEN. Distribution events leave 194 atomic GEN unexplained. This is one source-specific provider observation, not a trusted general fee profile or fully reconciled accounting. Broader fee, appeal and recovery scenarios remain unqualified. [Fee profiling documentation](https://docs.genlayer.com/developers/decentralized-applications/fee-profiling-and-estimation)

## 2026-12-18 qualification follow-up

- The published Clarke and Bradbury manifests each matched six critical addresses in SDK 2.2.0. This corroborates the deployment configuration. Current operator authority and full runtime qualification remain open. An additional Ethereum source supplied a finalized head, but its bounded log request did not yield a usable result. The authenticated historical Mainnet account proof remains scoped to its original checkpoint. [GenLayer networks](https://docs.genlayer.com/developers/networks)
- Read-only Hyperlane observations on testnet matched the router pair and quoted different effective fees for different transfer sizes. The one-atomic-unit sample required `2.500000000000000001` GEN before source gas. The one-GEN sample required six GEN before gas. The Base Sepolia collateral is a distinct ERC-20 asset. The unsigned inspection helper enforces the observed quote shape and returns no approval or signing operation. GenLayer-side security-module reads and live recovery remain unqualified. [Testnet registry proposal](https://github.com/hyperlane-xyz/hyperlane-registry/pull/1820)
- Relay's read-only public discovery returned no GenLayer chain on either registry. Guardian checks deployment evidence before provider proposal requests and again before quote verification. Provider selection continues to require qualified configuration. [Relay chain discovery](https://docs.relay.link/references/api/get-chains)
- The Foundation envelope inspector decodes bounded canonical ABI bytes without authenticating a relay, assigning a deployment, or supplying absent nonce and expiry values. Managed faucet challenge issuance enforces durable account and IP limits on its disabled local integration path. Managed claims, bridge execution and live messaging remain unavailable. [Foundation messaging boilerplate](https://github.com/genlayer-foundation/genlayer-studio-bridge-boilerplate) · [Foundation faucet](https://testnet-faucet.genlayer.foundation/)

## 2026-12-20 qualification follow-up

- Independent review approved the evidence for historical Mainnet checkpoint `0xc0f7`, after both providers corroborated the original rollup creation, the finalized canonical confirmation receipt and common finalized head. The prior `0xb759` observation remains historical. Shipyard reconstructs the pinned settlement header before reading current balances on the two shared-chain registry entries. Latest-state proofs and signing qualification remain unavailable.
- Full-node preflight verified the v0.6.1 release checksum manifest using trusted Sigstore metadata. Upstream WebSocket authentication and adequate local backing storage remain prerequisites to installing and qualifying the actual node. Clarke and Bradbury application execution remains disabled. Managed faucet, bridge and messaging work remains local or read-only, with no qualified operational claims, transfers or deliveries.
- Resource-constrained qualification uses the shared official chain HTTPS endpoint for EVM observations and deployment-specific remote IC HTTPS for simulation and IC lifecycle. The local readiness check corroborates the pinned block and deployment registry across both RPCs. Actual remote IC operator and runtime qualification remain open. The selected client path requires no locally installed node or personal Conduit WebSocket key.

## 2026-12-20 hosted qualification checkpoint

The controlled faucet criterion2.4 is passed for its separately finalized and reconciled0.001testGEN canary. That historical controlled scope does not enable public claims. The proposed public 50-GEN single-transaction service remains disabled, with real statistics unavailable until its distinct public journal and hosted controls are qualified.

The clean source-review candidate `fefd72d3e5021cdb5f7202fd91f8a72aadd37714` passed [manual GitHub qualification](https://github.com/gaymused/shipyard/actions/runs/50632746865):805tests passed,79skipped,zero failures; audit,copy,credential checks,lint,typecheck,optimizedNext,stagingWorker,target assertions and packaging dry-run passed. The workflow driver is main `50ac9fd94f8dada4418bda1479416854d1f84131`; its explicit checkout is the review candidate. Workflow-only main updates did not merge engineering application changes or deploy an application.

Local engineering source and its preserved owner overlay are separate evidence. Source `3306018d9e0b467a2e814b141926e3bd4315a649` plus the65path overlay passed isolated Next,stagingWorker and packaging; local tests847passed79skippedzero failures. One reviewed session-registry dependency copy was explicitly approved for the review branch; the other64owner paths remain excluded. The local originals remain unchanged.

Implemented read-only acquisition now checks testnet identity, original transaction, canonical blocks and balances, provider checkpoint agreement and lower ancestry, one bounded deadline and completion-time freshness. Operator authentication and independence must still be established for the actual providers. This code and its tests do not qualify a public signer or a hosted deployment.

Actual isolated free Redis synthetic tests verified one accepted reservation among eight contenders, application snapshot restore into a separate namespace, emergency pause, retained pending identity, reconnect and history isolation. Provider backup/restore, SupabaseRLS and live hosted claimant authentication remain unqualified. Current staging has no faucet OAuth or Turnstile bindings. No existing Supabase project is designated staging.

Original acceptance remains28passed,15blocked,zero failed. Production release,public payouts,unqualified signing,bridge execution and live messaging remain unavailable. Mainnet remains read-only. Independent internal reviews are not a professional external audit. No new payout,transfer,production deployment,Mainnet transaction,grant or monetary expenditure was performed.

## Maintenance

Current clarification, 2026-12-21: separate designated staging and scoped hosted database authorization and application-schema restore evidence now exist. This supersedes earlier account-discovery observations; it does not establish provider-level disaster recovery or hosted OAuth/Turnstile qualification. The public claim route remains unbound. An operator-only unsigned disposition now passes isolated hosted Redis race and recovery checks with synthetic records; it cannot release a potentially signed operation. No execution capability is enabled by these changes.

Update this matrix with dated, scoped evidence when an implementation, setting,
qualification or deployment changes. Preserve historical source, runtime and
deployment identities. Do not turn missing evidence into a passing state.
Sensitive security evidence stays in locally ignored engineering records.
