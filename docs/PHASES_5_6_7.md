# Phases 5, 6, and 7 implementation record

Status: Phase 5 implementation exit criteria are satisfied; Phase 6 records scope
is accepted. Phase 7 final interface and native-wallet checks passed, with the
reported physical wallet malicious-site warning still under investigation.
Production release qualification remains open. The owner authorized these phases
on 9 December 2026. See PHASE_5_ACCEPTANCE.md for the original exit-criteria map.

## Final implementation acceptance follow-up

The catalog now exposes partial fee profiles with current source identities and
finalized provenance. All twenty downloads passed exact-source checks in four
viewport/theme combinations, with no scanned axe findings or page errors.
The final regression passed 287 tests, with 66 opt-in checks skipped; all 34
source-bound host checks passed. The latest Next build passed and the locked
dependency audit reports zero vulnerabilities.

The actual MetaMask 13.60.0 extension passed a named application write using
the shared review service, a 0.000295695000018429 test GEN protocol deposit, zero
transferred GEN, accepted finalization, document reload, and read-back without
source editing. Earlier failed and recovered attempts remain retained.
Eighty system-appearance and twenty-eight failure-state checks passed on the
current optimized preview. The wallet-domain warning remains unresolved; these
passing implementation checks do not clear a provider risk classification.

## Physical mobile acceptance follow-up

The owner reported that MetaMask Mobile could not load the private HTTP URL and
that Safari/Chrome with Zerion failed with “failed to publish custom payload”
before a QR code appeared. Physical mobile acceptance is failed and remains open.
The follow-up adds explicit same-device MetaMask and Zerion pairing links,
manual-copy fallback when the clipboard API is unavailable, and a secure-context
check before remote pairing. A verified temporary HTTPS tunnel serves a restricted
public-read preview; admin and server write routes are blocked at its gateway.
The optimized Next build and 48 targeted regressions passed. The secure-origin
relay diagnostic reproduced code 3000, Unauthorized: origin not allowed. The
owner must add the exact temporary HTTPS origin to the existing Reown project
policy before physical retry. The actual localhost peer follow-up passed exact
MetaMask/Zerion handoff links, unavailable-clipboard fallback, approved pairing,
reload restoration, and disconnect. No physical-wallet success is inferred.

The owner later confirmed physical connection in both MetaMask and Zerion, but
reported malicious-site warnings in both wallets. Public-origin relay pairing,
reload and disconnect now pass. The observed Verify context is VALID with
matching origins and an unspecified scam flag. No matching published MetaMask
blocklist suffix was found; this does not determine the wallets’ other risk
checks. Signing acceptance is paused pending exact warning text and resolution.
No signature, transaction, read result or physical reload success is inferred.

## Acceptance continuation, 11 December

All twenty current template constructors and selected initial-state reads passed
on Studionet and Studio development preview. The Studionet report accounts for
all 81 public methods. The preview follow-up passed governance voting and
finalization and accepted arbitration. Its report also accounts for all 81 public
methods, with no missing reads, missing writes, or rejection-only methods.
These observations do not establish exhaustive branch or adversarial coverage. Canonical source changes invalidate earlier
observations, which remain retained as history.

Actual message delivery passed accepted parent and child finalization, duplicate
marker idempotence, and positive message-fee consumption. Actual recovery checks
passed queued cancellation, appeal settlement, and a top-up deposit increment.
The top-up parent independently finalized with undetermined consensus; successful
recovery settlement is not presented as successful contract execution. Failed
recovery attempts remain visible with separate envelope outcomes.

The real WalletConnect relay journey passed narrow-screen pairing, confirmed
reload restoration, and application disconnect on development and optimized Next
previews without uncaught browser or hydration errors. Qualification exposed
shared server-side wallet state. Each provider now creates its own configuration,
and the wallet control distinguishes reconnecting from connected state. The
peer refuses signing and does not replace the physical MetaMask Mobile check.
The owner identified an iPhone; physical-device results are still pending.
Actual funded MetaMask extension acceptance and the expanded failure sweep are
being completed. The expanded 28-case failure sweep and the 282-test automatic
regression passed. A subsequent 26-test wallet follow-up passed the explicit
authorization-rejection boundary. No additional paid AI calls or production application deployment
were made. Phase 5 and Phase 7 remain open until their remaining evidence passes.

## Application presentation and model evaluation update, 10 December

Recorded deployments now support deployer-published application names, purposes,
categories, maintenance reports, and named actions bound to the current runtime
schema. Publisher information is separate from receipt facts and cannot change
contract permissions, transferred values, or fees. The UI provides the application
actions before the advanced contract methods, using the same transaction review
and outcome tracking. Discovery supports application-name search and name, newest,
and oldest ordering.

Migration `20261210151814_deployment_presentations` adds append-only revisions,
deployer checks, atomic stale-edit rejection, and snapshot-aware catalog reads.
Seventeen isolated database checks passed before its hosted application. The
post-migration hosted advisor returned no warnings or errors, with thirty
informational findings. Browser roles cannot read or publish the underlying table;
public reads and authenticated publishing use the bounded application API.

The complete offline check passed 253 tests with 63 explicit skips; four subsequent
catalog tests passed separately. Current application-route, catalog, and generation
provider checks cover parameter compatibility, zero-price routing, output usage,
literal name filtering, stable pagination snapshots, ownership, and revision
conflicts. Live publishing accepted the dedicated test deployer's SIWE signature
and saved a qualification application. Its initial stale-edit retry encountered a
temporary runtime error; an early revision check now avoids unnecessary proof
requests for an already-stale edit while preserving the final database row-lock
comparison. Live requalification then passed: signed publishing, stale-edit
rejection, public retrieval, and discovery by application name. Four browser
checks passed across desktop/mobile and light/dark appearances, including the
configured runtime read, signed-out editing boundary, and accessibility scans.
The optimized Next build and final targeted lint checks passed. The local preview
at `http://localhost:3012` includes this correction. Vendor wallet signing,
funded action journeys, and the other outstanding release gates remain separate.

The owner approved a separate additional $0.50 model evaluation allowance. See
[AI model evaluation](AI_MODEL_EVALUATION.md) for current Inkling pricing, request
failures, free-model results, reservations, and the distinction between schema
acceptance and behavior. An evaluated free preview is now available and becomes
the default unless a model override is configured. It passed actual signed-session
generation, zero-cost reporting, a runtime schema check, and eight isolated tests.
No recurring paid budget was configured. These additions do not close the
remaining Phase 5 or Phase 7 gates.

## Decisions and boundaries

- The owner subsequently instructed execution in this order: Phase 6 records and
  security, Phase 5 behavior and fees, then Phase 7 workflow acceptance. The goal
  remains active until the remaining requirements are verified.
- On 10 December the owner explicitly chose public access to `/admin`, including
  analytics and supported maintenance actions, with no password or wallet sign-in.
  Earlier protected-admin qualification below is historical. Password login is
  retired; request limits, action validation, service-only database credentials,
  and independent finalized receipt evidence remain enforced.
- Preserve the approved landing reference, including its Field Console, blur,
  typography, graphics, and restrained signal accent. Use the shared semantic
  design tokens throughout the main application.
- First complete experience: discover a contract, inspect supported actions,
  review a transaction, and follow the outcome. The owner delegated this selection.
- The owner authorized **at most USD 0.50 total** for the paid generation evaluation.
  This is a one-time evaluation limit, not a recurring production budget.
  Reservations and reported costs are retained in the ignored local evaluation
  ledger. No paid call may exceed the remaining reserved budget.
- Preserve existing routes, records, public source bytes, and the owner's unrelated
  untracked monitoring script. No published Git history is rewritten.

## Implemented so far

### Data and authentication foundations

- Bounded streaming JSON request reader, including requests without Content-Length.
- Atomic Redis counter/expiry operation; callers can require durable enforcement
  and return unavailable when Redis fails.
- Five-second per-request Redis abort signals with retries disabled.
- Explicit server-only imports for database, Redis, sessions, and record services.
- Issued, origin-bound, single-use SIWE challenges, with a bounded development-only
  memory fallback. Production requires durable challenge storage.
- SIWE address, version, domain, URI, nonce, chain-number, issue-time, expiry,
  not-before, and optional scheme checks. Contract-wallet verification is attempted
  only through a registered chain RPC. EOA session checks and an actual EIP-1271
  fixture passed; mobile connectors and counterfactual wallets remain separate.
- Fixed HS256 wallet-session verification and bounded request bodies. Earlier
  admin sessions used a separate audience; those sessions no longer gate the
  owner-requested public operations dashboard.
- Additive evidence schema tested in disposable Postgres 17 databases and applied
  to the configured hosted database on 10 December 2026.
  It separates source releases, consensus environments, deployment submissions,
  confirmed transactions, contract deployments, and provenance links.
- Evidence inspection requires successful finalized execution, a qualified
  deployment payload, matching created address, valid sender, and genesis identity.
  Hosted Studio uses its observed JSON/base64 receipt layout. The consensus SDK
  path preserves original RLP code bytes rather than trusting its text conversion.
  Unknown or unavailable evidence stays pending. Failed execution is rejected.
- Source identity is SHA-256 of exact UTF-8 bytes. It is distinct from the SDK's
  keccak fee-profile source identity; neither is whitespace-normalized.
- Registry admission, listing, and source-matching routes use the evidence records.
  Legacy rows remain intact and are not treated as proof.
- Reputation is derived from unique confirmed source matches using the existing
  three-points-per-source-match rule. Unsupported fork measurements are unknown.

The first two migrations were recorded in hosted migration history:
`20261209192754_phase6_evidence_records` and
`20261210023856_phase6_sequence_access`. All ten existing tables were retained.
Postflight checks confirmed RLS on the new tables, invoker views and functions,
server-only view grants, and denied browser usage of the submission ID sequence.
The service-role Data API catalog request returned 200; an anonymous request was
denied. Hosted default sequence privileges were discovered in postflight and
removed by the second migration.

The subsequent `20261210083640_phase6_write_observations` migration adds an
invoker-only write-observation operation. Concurrent stale reads cannot overwrite
a finalized, failed, or cancelled outcome or change its sender, target, method,
or environment. Fourteen fresh-database checks passed after this addition.
The existing funded Studionet write was re-read and stored idempotently in a
live qualification test. Authenticated syncing accepts environment and hash only;
the server obtains sender, target, and outcome from RPC evidence.

History exposes server observations separately from browser recovery. Archive
imports are bounded, additive, and reviewed before writing to browser storage.
Imported terminal, fee-settlement, and recovery claims are discarded. Legacy
deployment references can be queued in bounded administrator batches and reconciled
from receipts. The existing daily schedule checks up to two pending references as
a fallback; prompt indexing is not promised.

Analytics ingest uses a fixed event vocabulary and bounded allowlisted metadata.
New events exclude source, prompts, URL queries, raw contract address claims,
user agents, and arbitrary errors. Signed-session attribution is derived on the
server. New events carry ingest version 2. Earlier salted hashes cannot be reversed
or reassociated automatically. Optional raw-analytics retention has bounded daily
cleanup. It remains unconfigured, so existing analytics are retained.

The CLI refused the plain loopback database's TLS connection even with sslmode
disabled; isolated queries therefore use the official Postgres driver. A hosted
CLI advisor attempt timed out. The recorded manual permission checks do not stand
in for a completed full advisor report. Hosted database connections require TLS.

### Interface

- Added `/dashboard` with the new editorial hierarchy, explicit browser-record
  counts, recent actions, environment readiness, and discovery/build entry points.
- Added `/settings` with appearance, wallet/session controls, environment policy,
  and transaction archive export.
- Added the shared application page layout and discovery components using the
  Phase 2 primitives. Discovery supports network selection, address-prefix search,
  source-match filtering, stable snapshot pagination, cancellation, and stale-response
  protection. Empty results describe Shipyard coverage rather than network absence.
- Rebuilt the deployment source workspace with bounded upload/paste, a text editor,
  optional lazy code editor, explicit runtime checks, and separate AI draft/test
  downloads. Generating a draft does not replace current edits automatically.
- Rebuilt history to distinguish browser recovery, confirmed address records, and
  earlier browser references. Confirmed history and public activity no longer read
  analytics as evidence. Landing application links now open `/dashboard`.
- The application shell and active routes now use the shared design system;
  transaction acceptance still requires the separate wallet qualification below.

Later work replaced active comparison, contract interaction, administration,
handoff, skills, journal index, and legal frames. Error, loading, not-found,
manifest, icon, and social-image surfaces follow the same semantic palette.
Administration retains date and environment filters, metric trends, daily data,
workflow observations, recent-event filtering, a keyboard-accessible details
dialog, and manual evidence maintenance. Analytics are labelled as reported
observations. The recorded route and selected workflow matrix passed; broader
wallet and keyboard qualification remains open.

The preview was restarted on port 3012 after a stopped process. Next reported an
internal Turbopack filesystem-cache error. Webpack then exposed a connector-barrel
dependency issue: unused vendor SDKs were being traversed. Shipyard now imports
the pinned WalletConnect subpath directly. Remote provider initialization is
deferred until a browser connection or existing session, so SSR requests do not
initialize WalletConnect clients. Dedicated initialization tests passed. Real
external-wallet recovery remains an earlier open gate.

### Earlier authoring baseline

All 20 existing templates were accepted by Studionet schema generation. Seventeen
Studio-dev checks passed; three requests timed out. This is **schema evidence**,
not execution or behavioral certification. A repeated, versioned runtime matrix,
behavioral fixes, mocked nondeterminism, and branch tests remain required.

The configured OpenRouter model metadata was rechecked. Its advertised context is
262,144 tokens, correcting the previous one-million-token claim. The unmeasured
"best overall" claim was removed. Additional models have not been certified.

The old-runner baseline above was followed by a source-and-runner migration of all
twenty examples. Canonical files live in `contracts/examples`; a generated bundle
and SHA-256 manifest carry the exact same bytes into the browser. All forty schema
checks passed on Studionet and Studio development preview. Twenty-one targeted
host-mock behavior checks passed, including authority, malformed output, source
failure, disagreement, state rollback, and bounded history cases. Qualification
records are tied to exact source hashes and invalidate when those bytes change.

All twenty constructors subsequently executed and finalized successfully on
Studionet using the dedicated funded qualification account. Protocol deposits
reserved across the run totaled 47,311,200,000,368,580 wei, approximately 0.04731
test GEN, below the run's one-test-GEN protocol-deposit ceiling. Constructor
success does not certify public-method branches, independent evidence validation,
adversarial NLP behavior, or measured branch fee profiles.

The subsequent exact-source read matrix passed 43 selected initial-state public
views across all twenty actual Studionet deployments. It re-read finalized
deployment evidence and matched source hashes before checking values. The first
bulk attempt was incomplete; the successful run paced hosted RPC requests and
allowed one bounded retry of an unavailable idempotent read. No value assertion
was relaxed, no transaction was sent, and this is not full public-method coverage.
The opt-in check is `tests/template-views-live.test.ts`; observed results remain
in ignored qualification storage. Public write and adversarial branches remain next.

Financial examples now describe their bookkeeping scope. The dispute ledger
requires distinct nonzero parties, restricts arbitration, and rejects unknown
decisions. The campaign ledger makes no deadline or transfer claim. Sports points
have bounded entries and reject unknown winners. Digital Pet's happy state is
reachable and its interaction-only behavior is explicit. Story, knowledge,
persona, debate, and constitution state and prompt growth are bounded; the
constitution demonstration uses an explicit owner policy rather than implying
member voting or treasury authority.

The one-time paid evaluation made six reserved requests. Four returned no usable
artifact: one timed out and three returned HTTP 429. A bounded counter retry passed
the Studionet schema check; an evidence-decision retry was rejected and included
unsupported runtime APIs. Both generated unittest artifacts failed in isolated,
network-disabled containers: the counter omitted its contract import, and the
decision tests supplied an incomplete GenLayer mock. Neither artifact is certified.

Known provider-reported charges total **USD 0.003764**. Total retained reservations
are **USD 0.4964352**, including requests with unknown charges, against the owner's
USD 0.50 cap. No further paid request is allowed under this evaluation at the
current conservative price reservation. No recurring production budget was set.

Offline source outlines now respect strings, comments, nested argument types,
collection defaults, and the actual contract class. Compatible constructor input
survives incomplete edits. Shared-source decompression stops at its output limit;
large source comparisons avoid quadratic allocation and preserve exact whitespace.

## Recorded checks

### Expanded runtime and fee acceptance

All twenty current sources passed both hosted schema checks and fresh Studionet
constructor checks. The selected live method ledger now covers sixty scenarios
across all twenty examples, including missing-match evidence rejection without
awarding points. Fifty initial-state views passed against fresh fixtures. The
method-level report covers all eighty-one public methods: no method lacks a live
observation, but Escrow arbitration and Sports Bet resolution have rejection-only
evidence and still require accepted outcome checks. Method observation does not
establish complete branch or adversarial coverage.
The revised Story and Digital Pet use source-input validation of creative output;
their earlier undetermined executions remain recorded. The GitHub example now
validates a bounded public user API response and checks that it identifies the
requested username before summarization. Its revised live summary, duplicate
rejection, and invalid-input checks passed.

The expanded host suite has twenty-six tests. Its parameterized checks exercise
rollback on disagreement and malformed/empty output for eighteen nondeterministic
methods, plus retrieval failures in all nine source-reading examples. These are
selected host simulations, not independent GenVM or security certification.

The resumed read-only fee export completed with one hundred finalized receipts.
The official pinned collector produced partial profiles for all twenty current
templates, preserving exact source identities and excluding historical revisions.
The exporter retains validated observations after interruption, and the profile
builder refuses incomplete exports. Message-producing and recovery fee behavior
remain unqualified. No additional paid inference or owner wallet funds were used.

Application information and configured actions are being bound to the verified
environment identity, including its genesis, instead of network/address alone.
Fifteen focused tests passed for the shared identity framing, reset detection,
application lookup isolation, and existing receipt evidence. The shared transaction
service repeats the expected identity check after review and at the provider
submission boundary. The full single-worker suite then passed 273 tests with 64
explicit opt-in skips. The optimized Next build passed. The browser refused a
read after a simulated genesis change, before a contract call, and actual signed
publishing passed with environment-bound and wrong-environment lookup checks.

The broader system-appearance sweep passed eighty route/width/theme checks across
twenty routes. Wallet connection and review dialogs passed eight accessibility
scans; four controlled-provider workflows passed cancellation and focus return,
account/chain changes, and rejected-submission recovery. The focus-return defect
found by the first attempt was fixed before repeating the checks. Real vendor
wallets and mobile connectors remain outside this evidence.

### Contract and package follow-up, 10 December 2026

Later live evidence probes identified text-format JSON parsing, misuse of the
non-comparative input callback, and a positional-only comparative argument on the
pinned runner. Candidate-generating callbacks now use comparative validation with
the observed positional signature. Source-grounded summary callbacks supply source
input independently. Structured model calls request JSON and validate the resulting
object. The oracle supplies its question, URL, and bounded source together to the
non-comparative helper. The original identity-style host mock masked this distinction;
the corrected harness now has 22 checks and records exact source hashes in its log.
The runtime matrix was repeated for all forty current source/environment pairs.
Earlier constructor, method, view, and fee observations below remain bound to their
original source hashes. Changed examples require new constructor and method evidence.

A further live probe showed finalized VM-return success with undetermined consensus
and unchanged state. All client/server success checks now require accepted consensus.
Thirty-eight focused regressions and an actual retained-receipt adapter test passed.
A read-only audit checked 333 receipt references, including all 261 successful
database records, with no unavailable receipts or contradictory database claims.
No hosted records were changed. Historical qualification outcomes were corrected
from current receipts while preserving their identities and deposit reservations.
See GENLAYER_RUNTIME_COMPATIBILITY.md for the observed API and lifecycle boundaries.

The source-input oracle revision subsequently passed all three selected live
scenarios: insecure-source rejection, oversized-question rejection, and an accepted
source-purpose query with correct answer and question read-back. Previous failed,
incorrect, and undetermined revisions remain in the ledger. The corrected UI also
recovered the actual finalized-undetermined fixture as failed, preserved that result
after reload, and passed four populated viewport/theme accessibility scans. The
latest complete automatic suite passed 244 tests with 61 opt-in checks skipped.

After the source revisions, all twenty current constructors passed with accepted
consensus, and the current selected method matrix passed 31 scenarios across eight
templates. The initial-state suite then repeated its selected public reads against
all twenty current deployments at a paced request rate and passed. An interrupted
constructor observation was resumed from its retained transaction without another
submission. An earlier read sweep hit the hosted RPC limit and is not passing
evidence.

The existing package also exposed a hosted address-casing mismatch: its checksum
address resolved while its lowercase catalog address did not. RPC-boundary checksum
normalization passed actual schema, exact code, and current-value checks. The full
Discover-to-contract journey then passed desktop/mobile search, navigation, read,
write connection gating, empty method search, and four light/dark accessibility
scans. No catalog address rewrite or new chain submission was involved.

The current-source fee export subsequently collected 59 finalized receipts across
all twenty examples and excluded 37 historical-source observations. The pinned
official collector built partial profiles with 1.25 headroom and exact source
identity. The selected method ledger retained 0.153761400001197885 test GEN in
protocol-deposit reservations, including earlier failed attempts. Profiles remain
qualification artifacts; expensive, message-producing, and recovery branches are
not fully covered.

The live read suite checked 43 initial-state views across all twenty deployed
examples. A separate set of seven fresh fixtures passed 28 deterministic write
scenarios, including successful changes, bounded-input rejection, duplicate and
closed-state rejection, and read-back after rejected execution. These observations
do not certify the untested nondeterministic branches or every actor permission.

Read-only receipt export collected 55 finalized observations: twenty original
constructors, seven fresh fixture constructors, and 28 method executions. The
official genlayer-test 0.30.2 collector produced partial profiles with 1.25
headroom. The isolated Python environment also pins genlayer-py 0.19.2. Profiles
retain exact source identity and branch coverage; they are qualification artifacts,
not published recommendations for untested branches. The method run reserved
0.082794600000645015 test GEN in protocol deposits under its one-test-GEN ceiling.
This figure is reserved deposits, not net consumed fees or paid AI generation.

The canonical multi-file probe passed schema checks on Studionet and Studio-dev.
On Studionet its constructor and subsequent write finalized successfully, and
read-back confirmed the local helper module executed. On-chain code bytes matched
the unchanged 1,049-byte archive. Both fee reviews used that same archive hash.
The separate package ledger reserved 0.004731120000036858 test GEN under its
0.1-test-GEN ceiling. No value transfer or paid generator request was involved.
Browser checks passed for the Build entry link, unchanged example download,
invalid archive rejection, actual runtime constructor fields, validation reset
after a network change, and the packaging guide. The populated package screen
passed four desktop/mobile and light/dark main-content accessibility scans, with
no overflow or uncaught page errors. Wallet review and browser recovery remain
separate checks. General archive source verification remains
outside the existing text-source verification claim.

The package workflow includes bounded local ZIP inspection, a pinned runner,
authoritative runtime constructor fields, schema rechecking before deployment,
exact byte fee identity, retained transaction identities, an example download,
and an in-app packaging guide. The implementation preserves archive bytes rather
than passing them through the SDK's text decoder.

The updated automatic suite passed 238 tests across 45 files; 59 opt-in tests
were skipped. Next and Vinext production builds, lint, type checking, copy and
credential scanning passed. The public preview runs the updated Next build.

The real browser fee-review path passed controlled injected-provider checks for
connection, switching to Studionet, exact archive identity, Escape cancellation,
account and chain changes during review, and a rejected wallet submission. Live
runtime and fee reads were used. The provider could not sign or broadcast, and
no successful transaction or editable Python history was fabricated. This does
not certify a wallet vendor, mobile connection, or a funded browser submission.

The latest Phase 6 follow-up is documented in PHASE_6_RECORDS_ACCEPTANCE.md. It
records complete legacy accounting and row preservation, the completed advisor
review and index fix, the isolated consistent-snapshot restore drill, public
operations access by owner direction, and EOA/EIP-1271 session qualification.
The protected-admin results below are evidence for the earlier access policy.

- Current full automatic suite: 211 passing tests across forty passing files;
  fifty-one opt-in tests in six files skipped. Skipped external checks are not
  passing evidence. The run used a single worker thread.
- Current type checking, lint, copy scanning, credential scanning, and generated
  template-source consistency checks passed after the code readability pass.
- Fourteen isolated database checks passed, including write-observation concurrency
  and terminal-state consistency. Forty VM schema observations, twenty-one host-mock
  behavior checks, and twenty finalized constructor executions are recorded above.
- Both current production builds passed: Next and Vinext/Cloudflare. Wrangler's
  packaging dry run passed without uploading a Worker: 164 client asset files,
  8,601.26 KiB total upload, 2,528.03 KiB gzip. Upstream source-map, chunk, and
  route-classification warnings remain; these figures do not measure browser speed.
- The final optimized-build browser sweep passed seventy-two checks across eighteen
  route cases, desktop/mobile, and light/dark themes. No uncaught page errors,
  horizontal overflow, or axe findings were recorded in the scanned main content.
  The protected administrator dashboard passed four additional theme/viewport scans.
- Workflow checks passed for system appearance and reload persistence, invalid
  archive rejection, archive download, example search and keyboard activation,
  transfer into Build, source editing, optional editor loading and source retention,
  clearing source, discovery failure, administrator sign-in, and sign-out. After
  sign-out, the administrator API returned HTTP 401. Editor resource timings are
  recorded locally; advanced Monaco assets were requested only after opening it.
- The actual deployed Studionet fixture returned its previously confirmed value 42
  through the public read form without a connected wallet or editing Python.
- Landing and design-reference follow-up passed twelve viewport/appearance cases,
  including system mode, eight explicit-theme axe scans, dialog Escape/focus return,
  keyboard tab navigation, mobile menu dismissal, and rendered punctuation checks.
- Earlier incomplete sweeps timed out; a later detail-page scan found a low-contrast
  loading control. Disabled-button opacity was increased and the seventy-two-check
  sweep passed after rebuilding. Earlier attempts are not acceptance evidence.

Earlier incremental checks, retained as historical context:

- First security subset: 24 passing tests.
- Expanded authentication/evidence subset: 25 passing tests using one worker thread
  after concurrent fork startup timed out on the local machine.
- Eleven isolated database integrity checks passed, including concurrent confirmation,
  idempotent source matching, cross-environment identity, browser-role denial,
  immutable source records, and resistance to fabricated analytics.
- The first dashboard request returned HTTP 200. Full route/browser qualification
  will be repeated after the UI migration.

## Work still required

1. Complete broader operational configuration/provider recovery qualification.
   Legacy reconciliation preserved all 444 rows: 258 confirmed, 96 rejected, and
   90 explicitly unresolved historical/public-network references. Five additive
   migrations are applied. The complete advisor report and missing-index fix,
   seventeen isolated database checks, updated 19-table snapshot restoration, and
   EOA/EIP-1271 session qualification are documented in PHASE_6_RECORDS_ACCEPTANCE.md.
   Full cross-device transaction recovery is not inferred from manual observations
   or archive references.
2. Continue independent execution and adversarial acceptance of generated output.
   The zero-price preview is available with authentication, durable quotas,
   price checks, bounded repair, and explicit schema/test status. Both authorized
   paid evaluation ledgers retain their conservative reservations. No recurring
   paid budget is configured; this remains required before enabling paid requests.
3. Qualify public-method branches for all twenty updated examples, including
   independent evidence checks, adversarial inputs, and measured branch fees.
   All forty current source/environment schema pairs passed; the host suite now
   has twenty-six tests with broader failure-path scenarios. Story, Pet, GitHub,
   and financial source changes require fresh exact-source constructor/method
   evidence. The generated qualification manifest and retained ledgers distinguish
   those revisions. Earlier profiles and initial-state reads do not transfer to
   changed source. Broader branch, message-fee, and browser acceptance remains open.
4. Complete broader keyboard, failure-state, and real wallet workflow qualification
   beyond the recorded automated route and selected interaction checks.
   Application, administration, handoff, editorial, legal, metadata, and error
   surfaces have been rebuilt; implementation alone does not close the UI gate.
5. Complete the remaining operations and fee gates in RELEASE_QUALIFICATION.md.
   The eleven high dependency audit entries were resolved through a reviewed,
   pinned consumer update; current audit findings are zero. No risk exception
   was used and no production application was deployed.

Earlier open gates in RELEASE_QUALIFICATION.md remain open unless new evidence
explicitly closes them. In particular, no new public IC node URL or full public
network workflow is presumed.
