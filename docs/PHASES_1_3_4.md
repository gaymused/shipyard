# Phases 1, 3, and 4 implementation record

Recorded: 9 December 2026.

Status: local implementation delivered; release qualification remains open.

The selected phases establish engineering standards, current GenLayer integration,
and a shared transaction lifecycle. Phase 2 is now in progress using the owner's
approved reference. Its landing page, shell, themes, primitives, and product studies
are recorded in PHASE_2_DESIGN_FOUNDATION.md. Full route migration remains Phase 7.

## Phase 1: baseline and repository standards

- Recorded Node 22.13.0 in `.nvmrc`, package requirements, CI, and documentation.
- Updated and locked GenLayer JS 2.2.0, Next 16.5.1, Viem 2.58.10, Vinext 1.4.8,
  its Cloudflare integration 1.5.1, and Wrangler 4.172.1.
- Regenerate Next route types before TypeScript checking. Migrated the framework
  request interceptor to `proxy.ts`, supported by both build paths.
- Added source punctuation and credential-pattern checks to the local and CI checks.
  Removed unsupported dash punctuation from owned source, interface text, public
  resources, agent instructions, and maintained planning documents. Excluded
  dependencies, generated caches, Git history, on-chain bytes, and user content.
- Rewrote the README and deployment policy; corrected unsupported availability,
  gasless, speed, faucet, and network claims. Updated contribution and review rules
  for professional writing and new Conventional Commits. Published history remains intact.
- Guarded the Cloudflare production command and selected its environment before
  compilation. Validate the generated Worker name before publication. Removed the
  duplicate Vercel cron declaration from source; remote configuration is unverified.
- Created a [complete work-item backlog and repository inventory](IMPLEMENTATION_BACKLOG.md).
- Documented every remaining audited package in the [dependency review](DEPENDENCY_REVIEW.md).

The credential-pattern scan establishes the absence of detected patterns in scanned
owned source. It does not establish historical credential revocation. Gate G-02
requires provider records and replacement-secret verification without publishing values.

## Phase 3: compatibility and environment identity

One registry supplies wallet configuration, selectors, API validation, discovery,
faucet links, environment availability, and machine-readable capability information.

| Environment | Result |
| --- | --- |
| Studionet, 61999 | Default. Hosted identity, fee capability, and modern/legacy single-file schema probes passed. |
| Studio development preview, 61997 | Added as a separate resettable preview. The same read-only probes passed. |
| Localnet, 61127 | Retained. Requires a compatible local instance; none was running for qualification. |
| Clarke, 4221 | Added with its SDK preset and AddressManager. Writes require a configured, qualified node. |
| Bradbury, 4221 | Preserved with a separate AddressManager. Writes require a qualified Phase 3 node. |
| Asimov | Removed from new transactions. Historical records and links remain addressable; availability is not guaranteed. |

Clarke and Bradbury are distinct consensus deployments on one wallet chain.
Before public-network writes, check chain ID, genesis, AddressManager, its resolved
contract addresses, consensus-to-manager identity, deployed code, and GenVM sync.
Resolve contract addresses at one block snapshot and compare their fingerprint
again after fee review. A reachable L2 RPC does not establish Intelligent Contract
capabilities. `gen_protocolVersion` is reserved and is not a readiness test.

Hosted checks use the actual fee capability and bounded requests. Unknown capability
or a failed check blocks the dependent write. Health polling is bounded and avoids
overlapping checks. Server readiness checks do not contact a user's Localnet.
Localnet publication remains browser-local; hosted source verification rejects it
instead of attempting to contact a service on the hosted server's loopback address.

Current executor 0.4 and legacy source runners have separate versioned manifests.
The modern generation prompt uses the current import, contract base class, runtime
types, and nondeterministic API naming. Runtime schema validation remains mandatory.
Both hosted environments accepted minimal modern and legacy single-file schema
probes. Multi-file packaging, custom node profiles, and all-template behavior are
not certified by those probes.

Transaction Kit was assessed but not added: its observed release candidate pins
GenLayer JS 2.0.0-rc.1, while this implementation targets 2.2.0. The direct SDK
integration supplies the shared lifecycle without an incompatible dependency set.

Read-only L2 AddressManager queries confirmed all six Clarke addresses against the
selected SDK. Bradbury ConsensusMain and ConsensusData matched; further requests
were rate-limited. This is not complete Bradbury qualification. No public-node
credential or suitable node endpoint has been inferred.

## Phase 4: reviewed submission and durable tracking

Deployment, writes, test deployment, comparison, and agent handoff use the same
transaction service. Runtime schemas validate arguments. Integer precision,
constructor order, collection structure, addresses, booleans, and defaults are
handled explicitly; malformed input does not silently become a different value.

Before signing, the service obtains a live protocol quote and displays transferred
GEN separately from the protocol deposit, allocations, price caps, and funded appeal
posture. Network defaults are labeled as defaults. Quote changes, expiry, account
changes, or deployment identity changes require review again or stop submission.
Wallet signing is coordinated across workflows to prevent competing network changes.

The provider adapter records the returned submission hash before the SDK waits for
confirmation. Public settlement hashes and GenLayer transaction IDs are distinct.
A later RPC error retains the recorded identity. Browser History can resume tracking
without submitting another action. Pending records survive the terminal-history cap.
Deployment source and history use environment-aware keys; ambiguous legacy caches
are preserved without assigning them to an unproven environment.

The lifecycle distinguishes submitted, queued, executing, decided, finalized,
failed, cancelled, and unresolved states. A finalized protocol state requires
successful execution before completion is shown. A deployment also requires a valid
contract address. Tracking errors do not establish failure or success.

Recovery availability is checked against current state. Appeals require the current
decision ID and authoritative charge. Fee top-up requires successful current gas
simulation and a fresh quote. Studio cancellation uses the selected wallet connector
and the supported signing protocol. Recorded recovery hashes survive interrupted
confirmation. Funded recovery execution is still a qualification gate.

Faucet controls open the supported faucet and refresh the real balance. Opening a
link is not labeled as a successful funding request. Consumed fees and refunds remain
explicitly unavailable when the receipt adapter cannot supply them; no zero values
are fabricated. Server synchronization of authoritative transaction records belongs
to Phase 6. Current recovery is limited to this browser's storage.

The existing server trust limitations remain assigned to Phase 6: registry admission
can retain unproven submissions, server activity and history use analytics events,
source comparison normalizes whitespace, and attribution updates need atomicity.
These changes do not certify those records as authoritative or complete their
security repair. The backlog retains the associated authentication, privacy,
rate-limit, validation, and reconciliation work.

### Supported fee-profile subset

Import accepts a bounded JSON object with version `1`, optional `sourceHash`, optional
`network` and `measuredAt` provenance, optional `deploy`, and a `methods` dictionary.
Each allocation uses decimal integer strings for `leaderTimeunitsAllocation`,
`validatorTimeunitsAllocation`, and `executionBudgetPerRound`. Optional fields are
`totalMessageFees` and `rotationsPerRound`. The target's live estimator prices the
allocations. Network provenance is not a claim that local measurements certify the
target. A supplied source hash must match the reviewed source.

Unsupported allocation fields are rejected instead of silently discarded. This is
a deliberately limited adapter, not a claim of support for every profiler output
version or nested message-allocation format. No measured profiles were invented.
Representative expensive and message-emitting branch measurements remain G-05.

## Validation evidence

The recorded local checks include punctuation scanning, credential-pattern scanning,
ESLint, TypeScript with regenerated routes, automated transaction/encoding/network
tests, Next production compilation, and the Cloudflare Worker production build.
The local execution runtime is Node 24.11.0. The repository's Node 22.13.0 minimum
and CI selection were aligned to dependency requirements; that exact runtime was
not executed locally during this change.

At the earlier implementation baseline, clean `npm ci` succeeded and the automated suite passed 121
tests across 18 files; the separate opt-in hosted suite passed all six read-only
checks. The standard suite skips those six external checks unless explicitly enabled.
Both baseline production builds and Wrangler's packaging dry run passed. The generated
configuration names `shipyard-production` and declares `10 0 * * *` as its cron.
The follow-up qualification below records the subsequently inspected live schedule.

Wrangler measured 11,014.41 KiB total upload, 3,066.68 KiB gzip, 535 modules, and
292 asset files. These are build artifact measurements, not browser loading or
Worker cold-start measurements.
The optional live suite performs six read-only hosted capability/schema checks.
It does not deploy, sign, transfer funds, or prove full contract behavior.

Build warnings remain for Vinext/RSC source-map generation, some dynamic imports,
plugin timing, and large wallet-related chunks. These require bundle and source-map
review; increasing warning thresholds would not fix them. Browser performance,
WCAG conformance, generation quality, production error rates, and funded transaction
completion were not measured in this change. Missing measurements are not zero.

## Remaining acceptance evidence

These are tracked gates in the backlog. Their absence prevents unconditional phase
closure or a production-ready claim:

1. Remediate exposed dependency findings or explicitly approve owner-assigned,
   time-bounded exceptions. No exception has been presumed.
2. Verify that the previous Vercel host has no active scheduler and complete the
   remaining operations recovery checks. The Cloudflare schedule has been read
   remotely. The historical rotation item was closed by the owner's instruction;
   no rotation is required or claimed.
3. Keep Clarke and Bradbury contract writes unavailable until a qualified
   Intelligent Contract node is supplied. They are excluded from the current
   enabled release scope. Localnet still needs a compatible instance.
4. Exercise funded deployment, writes, rejection, insufficient funds, refresh,
   delayed finality, cancellation, top-up, and appeals with a dedicated test wallet.
5. Measure representative fee branches and extend profile/receipt adapters where
   supported evidence requires it. Add comparative timing and fee metrics.
6. Complete Phase 2 design primitives, then verify transaction views on mobile,
   with keyboard navigation, and in both themes. Complete the full redesign in Phase 7.

## Follow-up qualification on 9 December 2026

A dedicated disposable test account was funded with test GEN through the official
Python SDK on Studionet. The opt-in funded test passed deployment, write, read-back,
expected execution failure, and resumed observation through the shared service.
Public evidence is recorded in RELEASE_QUALIFICATION.md. The budget seed was
deliberate provisioning headroom, not a measured branch profile. Cancellation,
top-up, appeal, and representative branch profiling remain unqualified.

The live Studio v2 receipt supplied settled paid/refund accounting. The adapter
now derives consumed protocol fees for the observed single-contribution,
non-appeal format. It rejects unsafe JSON numbers and leaves unsupported accounting
unknown. Transferred value and wallet gas remain separate.

Cloudflare's live production Worker has one schedule, `10 0 * * *`; remote
deployment history also records a code rollback drill. This does not prove data
restoration or absence of a Vercel scheduler. Vercel CLI authentication was not
available. No production publication, database migration, or credential rotation
was performed.

## Upstream evidence

- [GenLayer environment configuration](https://docs.genlayer.com/developers/networks.md)
- [GenLayer JS reference](https://docs.genlayer.com/api-references/genlayer-js)
- [Consensus v0.6 migration](https://docs.genlayer.com/developers/consensus-v06-migration)
- [Fee profiling and estimation](https://docs.genlayer.com/developers/decentralized-applications/fee-profiling-and-estimation)
- [Executor 0.4 runner manifest](https://sdk.genlayer.com/v0.6.0-rc18/executor/v0.4.0/python-sdk/available-runners.html)

The installed SDK 2.2.0 source and type declarations were also inspected. Where
rendered documentation and versioned source differed, compatibility was checked
against the pinned implementation and read-only probes rather than assumed.
