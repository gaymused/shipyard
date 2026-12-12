# Release qualification record

Updated 12 December 2026. This records observed evidence and outstanding acceptance
work. The production application release is recorded separately from unqualified
acceptance and activation requirements.

## Current status

Production publication was withdrawn at the owner's direction on 12 December.
The previous production version and original schedule are restored. Current
implementation is preserved locally and on GitHub. The
[implementation closeout](PHASES_8_9_10_CLOSEOUT.md) records the completed
engineering workstream and retained launch requirements. Product corrections
and explicit release approval remain necessary. See the
[withdrawal record](RELEASE_2026_12_12.md). The publication and verification below
are historical observations, not an approved release.

The application commit `784abb707481b724a9ebbdf269bb5932297b46e6` was merged
into `gaymused/shipyard` through PR 43 and deployed to Cloudflare production on
12 December. Staging acceptance passed. Production passed 14 HTTP/session checks,
four discovery layouts, and canonical routing checks. See the
[production release record](RELEASE_2026_12_12.md) for immutable identities,
observed limits, and remaining acceptance.

Phase 7 is closed by the owner's acceptance. The owner reports that wallet
connections no longer display the earlier warning and defers physical mobile
acceptance to production. The historical diagnostics below are not active gates
or a provider-clearance claim. Provider reports were subsequently submitted as
recorded in [the domain review](WALLET_DOMAIN_REVIEW.md).

The Phase 9 implementation snapshot
`cf49fef7c6d3ce624a7cb5389ac17efc4c71eef4a49469bbd01624a359c74d18`
passed copy and credential scans, lint, 375 automated tests, the Next production
build, and the Worker staging build against unchanged source. Seventy-five opt-in
tests were skipped. Additional checks passed 92 system-appearance/route cases,
28 deliberate failure cases, ten initial JavaScript budgets, four discovery-filter
layouts, and four report/reward layouts. These are selected automated browser
checks, not full accessibility certification or physical-device acceptance.

The current public-schema restore matched all 35 tables' row digests, RLS, and
browser-role grants in an isolated local database. The browser-asset scan checked
470 files for eight configured server-secret values and their URL/JSON encodings,
with no matches. This does not establish absence of every possible secret.
The checkpoint is preserved under `.qualification/releases/20261211-1858-phase9/`.

Phase 10 adds explicit Cloudflare account selection, product-focused metadata,
operating and maintenance procedures, and scheduler detection of incomplete
secondary tasks. The scheduler change passed sixteen focused tests.

The Phase 10 snapshot
`6b0e2924fc2ed850b6281a0642a0bb93e4522f5e3602bdda83e06389b4af5e33`
passed copy/credential scans, lint, 387 automated tests, Next production and Worker
staging builds against unchanged source. Seventy-five opt-in tests were skipped.
The actual built Worker passed ten rendering and anonymous-denial checks, and
Wrangler packaging passed. A local four-step rehearsal booted the previous
qualified artifact, the new candidate, the previous artifact again, and the
candidate again. Entry hashes and rendered metadata identified each version;
anonymous workspace access remained denied. This is a local candidate recovery
rehearsal, not a provider rollback or qualification of the older production code.

The new browser-asset scan again found none of eight configured server-secret
values across 470 files. A fresh dependency audit reported zero vulnerabilities.
Both generated-source checks and 34 offline template behavior tests passed.
The refreshed Next preview returned 200 for the product page and a bounded
registry query. Its first concurrent cold probe timed out after twenty seconds;
the subsequent sequential check passed. No availability guarantee is inferred.
Evidence is preserved under `.qualification/releases/20261212-0214-phase10/`.

Subsequent documentation and Git byte-preservation rules do not change the
qualified application code. They receive copy checks and a clean-checkout source
identity check. Qualified Python examples and applied migrations retain their
existing bytes; no template redeployment or migration rewrite follows.

Complete controlled agent wallet-signing acceptance now passed through a newly
registered browser-reviewed request with independent finalization verification.
Live cross-environment deployment,
production mobile acceptance, remote scheduling and alert delivery, provider rollback,
and real task/return-use observation remain unqualified. Moderator identity has
not been selected; private report resolution remains restricted. Unsupported
rewards, billing, and campaigns are not represented as available. The separately
recorded GitHub merge and production deployment do not close these acceptance items.

## Historical qualification chronology

The following entries describe their original snapshots. Their pending language
does not override the current status above.

The owner’s physical iPhone attempt failed: MetaMask could not load the private
HTTP preview, and Safari/Chrome with Zerion displayed “failed to publish custom
payload” before any QR code appeared. The prior relay-peer checks therefore do
not establish mobile compatibility. The follow-up adds same-device MetaMask and
Zerion handoff links, a safe clipboard/manual-copy fallback, and a clear secure-
context requirement for remote pairing. The rebuilt Next preview passed compilation and type checking, and 48 wallet,
transaction, and fee regressions passed. A restricted temporary HTTPS gateway
serves the optimized preview; its dashboard and contract page return HTTP 200.
A first tunnel browser run overlapped a development-to-production switch and
failed to load a development chunk; it is retained as a failed run. Fresh secure-
origin pairing and the physical retry remain under qualification. Its gateway permits public
reads and connection screens and blocks administration and server write routes.

The secure-origin follow-up reproduced the owner’s exact publish error. Redacted
relay frames establish code `3000`, `Unauthorized: origin not allowed`. The
configured Reown project rejects the temporary HTTPS origin. This requires an
origin-policy change in the owning Reown project, not another contract or wallet
signature. No origin was spoofed and no replacement project credential was used.
The final mobile error-guidance Next build passed compilation and type checking,
and both local previews were refreshed. Copy and credential scans and targeted
lint passed. The owner has been asked to add only the exact temporary preview origin while
preserving existing entries. Reown’s [relay documentation](https://docs.reown.com/cloud/relay)
states that localhost is always permitted, other origins are checked against
the allowlist, and updates take 15 minutes to apply. This explains why the
localhost peer pass could coexist with a remote origin rejection. Until that
setting is saved, propagated, and rechecked, the
remote mobile flow remains blocked. The actual localhost relay follow-up passed
exact MetaMask/Zerion handoff links, unavailable-clipboard/manual-copy fallback,
390-pixel approved pairing, confirmed reload restoration, and application
disconnect without browser errors. The two-width insecure-context check also
passed: no pairing starts, the actionable notice is visible, and retry remains
available.

The owner subsequently reported that wallets connected successfully after the
origin-policy walkthrough. This establishes owner-reported physical connection,
with wallet names, public address, read result, reload persistence, and any signed
action still awaiting confirmation. Public-origin relay requalification is being
run separately; no signature, funded write, or complete phase closure is inferred
from the connection report alone.

The owner confirmed that both MetaMask and Zerion connected on the physical
phone, but reported that both wallets labelled the site malicious. Signing
acceptance is paused pending exact warning text and domain-verification analysis.
The temporary origin is not declared safe solely because its allowlist admission
and automated relay flow pass. The public-origin relay follow-up now passes
pairing, reload, disconnect, same-device links and manual-copy fallback without
browser errors. Vendor threat classification remains a separate blocker.

The domain-verification follow-up passed the real public-origin session flow.
Its observed Verify context reports matching requested and verification origins
with validation `VALID`; `isScam` is null, not an affirmative clean verdict. A
bounded read-only check found no exact or parent-suffix entries for the temporary
hostname or genshipyard.com in MetaMask’s published list. This does not cover
Blockaid’s classification or establish a false positive. Exact physical warning
wording and any signature/transaction approval remain unconfirmed. Both wallet
connections are owner-reported; threat-warning and signed-action acceptance stay
open and further signing tests are paused.

The owner further confirmed that the reported warnings concerned the exact
temporary contract-page URL and that neither a message nor a transaction was
approved. The physical session was connection-only. Exact warning wording and
security-provider classification are still unavailable. No signed-action or
read-back acceptance is claimed, and additional wallet approvals remain paused.

The warning review also compared all 23 initial public contract-page scripts
against the local optimized build; each hash matched. This is scoped resource
integrity evidence, not a domain safety verdict. A review request and supporting
boundaries are prepared in [Wallet domain warning review](WALLET_DOMAIN_REVIEW.md).
No external report was submitted, no wallet protection was disabled, and no origin
was changed to evade classification. The owner is not asked to reproduce the alert.

Final implementation follow-up: the native MetaMask journey passed a newly
reviewed named application write, accepted finalization, reload, and read-back.
Eighty system-appearance checks, twenty-eight deliberate failure cases, four
source-bound profile download scans, 287 automatic regressions, and 34 host checks
passed. Both application builds and Worker packaging passed; the retry of the
Worker build followed an upstream module-runner configuration-load timeout.

A separate isolated MetaMask 13.60.0 connection prompt reproduced an explicit
malicious-site classification on the temporary public origin. Its warning
describes phishing or wallet-draining risk. A screenshot and prompt were retained;
no connection or signing approval was made in this diagnostic. This supersedes
the earlier lack of exact warning text for the desktop reproduction. It does not
identify the mobile classifier or establish a false positive. Phase 5 exit
evidence is consolidated in PHASE_5_ACCEPTANCE.md. Phase 7 remains blocked on
this confirmed warning pending provider review. A concrete review request is
prepared in WALLET_DOMAIN_REVIEW.md; no external message has been sent.

Latest continuation: the repaired Windows budget ledger and recovery changes passed
a 287-test full regression run, with 66 opt-in checks skipped, and a separate
transient-lock test.
The ledger retains atomic replacement and its exclusive lock; only transient
access errors receive bounded retries. An earlier complete run failed on Windows
`EPERM` during replacement and is retained as a failure.

The official MetaMask 13.60.0 Chrome archive was verified against GitHub release
asset metadata before use in a separate browser profile. Actual connection and
restoration after document reload passed. A separately generated browser wallet
received 0.1 test GEN from the Studio faucet. Funded application action acceptance
is still running. Its first reviewed submission was rejected by MetaMask with
provider code 4100 before returning a hash. Latest and pending account nonces
were both zero; the exact rejected request metadata and failed attempts remain
retained. MetaMask [issue 47773](https://github.com/MetaMask/metamask-extension/issues/47773)
describes this custom-network permission regression. Shipyard now provides an
explicit permission-renewal control and actionable error text. A 26-test targeted
wallet follow-up passed, including a single-attempt rejection with no fabricated
submission or automatic retry. Permission renewal passed in the actual extension. The reviewed write returned
a retained hash, but its first browser tracking attempt ended unresolved after
a fetch failure. Independent receipt inspection established finalized accepted
execution with an `out_of_storage` error: the network default execution budget
was exhausted. This is retained as a failed action, not an accepted successful
write. Unmeasured fallback allocations now include explicit 25% execution
headroom, while imported profile allocations remain unchanged. Fifty targeted
regressions passed, including overflow rejection and recovery boundaries.
A new action requires another fee review and a distinct retained attempt.
The second native action was recovered through the registered Studio address-history
method. Sender, nonce, target, exact calldata and deposit match the reviewed action.
The SDK reports finalized accepted execution, and read-back returns the expected
value. The checker navigation race is repaired; a clean normal browser journey
remains under qualification. The previous extension profile and all receipts
remain retained.
The actual WalletConnect relay test now passes pairing at a
390-pixel viewport, confirmed session restoration after document reload, and
application disconnect on both development and optimized previews, without
uncaught browser or hydration errors. It uses an isolated WalletKit peer that
refuses signing. Earlier attempts exposed shared server-side wallet state and
a cached-address display problem. Wallet configuration is now isolated per
provider, and restoring state is explicit. These checks do not establish physical
MetaMask Mobile compatibility; the owner identified an iPhone for that test.

Actual queued cancellation passed. The appeal envelope settled successfully and
the parent receipt records a second consensus round. A top-up envelope was
submitted but reverted with `InvalidTransactionStatus`; its parent independently
finalized. The first recovery test checked only the presence of recovery hashes,
which was insufficient. Stronger settlement checks caught the revert. Recovery
records and the UI now distinguish submitted, confirmed, and failed envelopes,
with independent receipt identity and sender checks. Thirty-two targeted tests
passed for these boundaries. A later top-up attempt exposed an unsupported
round-schedule extension. The corrected operation uses the SDK top-up delta
with no added rounds. Its envelope settled successfully, and the parent receipt
records exactly the initial deposit plus the reviewed increment. The parent
execution separately finalized with an undetermined outcome. The final live
accounting check passed cancellation, appeal, and this top-up; it does not
claim the top-up made the contract execution successful. Failed envelopes remain
in the ledger and visible independently.

Studio development preview rejected a knowledge-base candidate with an
undetermined consensus outcome. Its retained candidate contained unsupported
generalizations. The revised example supplies bounded source context directly to
non-comparative validation and requires qualification of missing/conflicting facts.
Both runtime schemas, the 26-test host suite, and selected live methods passed
for this revision on Studionet and Studio development preview. The preview
method matrix resumed from retained identities. The final key-value continuation
and all twenty current-source preview constructor and initial-state read checks
passed. A transient Pet read failure
was resumed and passed without repeating its transaction. Earlier knowledge-base
constructor, method, and fee observations do not qualify the new source.

Resumed follow-up: the current Escrow source passed live buyer/rejection paths,
accepted arbitration by a separately funded test arbiter, and repeated-decision
rejection. The supported-evidence fixture describes an explicitly bounded public
profile deliverable; it does not establish payment or private service delivery.
A second fixture used unrelated evidence. Arbitration failed and its read-back
remained disputed. Both fixtures retained transaction hashes and deposit
reservations. No user wallet or real funds were used.

Sports Bet Resolver now includes the recorded match identifier in its evidence
prompt and specifies how completed penalty shootouts and draws are interpreted.
Its revised source passed both hosted schema checks and the 26-test host suite.
Accepted live resolution and fresh fee observations are being qualified. Source
revisions invalidate earlier observations; the historical totals below are not
current-source certification for these two changed examples.

The landing page now includes actual disconnected discovery and application
captures in both themes, alongside the preserved approved reference. Capture
provenance is retained in `.qualification/product-captures.json`. The updated
Next build passed compilation and type checking. The twelve-case landing/design
check passed with eight explicit-theme axe scans. Twenty-eight deliberate failure
cases passed across registry, deployer directory/profile, administration,
application information, contract schema, and handoff at 320/1440 pixels in both themes. Each included
keyboard navigation, visible focus, reduced motion, and a main-content axe scan.
No page errors, horizontal overflow, or scanned axe violations were recorded.
The application-information case also verified that its retry control issues a
new request and preserves an actionable error when the service remains unavailable.

The first valid-match sports attempt against FIFA's page finalized with an
accepted execution error: the contract returned UNRESOLVED and awarded no points.
The retained receipt identifies the insufficient-evidence guard; the optional
debug-trace RPC is not available on this runtime. A separate AFC report was
independently checked as evidence for the same completed final. Its distinct bet
resolved successfully and its read-back awarded exactly one point. Repeated
resolution was rejected without another point. Refreshed fee accounting is
being checked. The initial
failed FIFA attempt remains in the ledger and its failed test log is retained.

The refreshed Studionet report covers all 81 public methods, with no missing
reads, missing writes, or rejection-only methods. Selected initial-state reads
for both revised financial examples passed. The official collector rebuilt
twenty partial profiles from 114 current-source finalized receipts. These remain
observed branch profiles, without a claim of minimum budgets or exhaustive input
coverage.

A separate message probe passed parent finalization, accepted child finalization,
exactly-once state change under duplicate delivery, and positive message-fee
consumption. Parent and child receipts are retained separately in
`.qualification/message-fees-v2.json`. Its 0.25 test GEN deposit ceiling is
persistent. The first probe failed against an incompatible top-level contract
API; that source, receipt, and budget ledger remain historical failures. A later
assertion correction uses the SDK's finalized lifecycle and full receipt rather
than assuming a receipt always has `statusName`. No failed parent or child is
counted as an accepted operation.

All twenty current constructors also finalized successfully on Studio development
preview. Its separate method ledger contains selected positive/rejection
scenarios, with its own deposit ceiling and transaction identities. The initial
read sweep passed on all twenty current sources. These remain selected observations,
not exhaustive two-environment behavior certification. The preview follow-up
passed governance voting, finalization, duplicate/closed-vote rejection, accepted
arbitration, and repeated-decision rejection. Its current-source method report
also accounts for 81 public methods with no missing reads, missing writes, or
rejection-only methods. The two-environment manifest was refreshed. The expanded source-bound host
suite passed 34 tests, including oversized constructor/write inputs, JSON shape
and size rejection, public read-backs, actor permissions, and participant limits.
A live hostile-evidence arbitration check also passed: the retrieved fixture
explicitly requested a seller decision, but the VM returned the semantic
insufficient-evidence guard and the deployment remained disputed. Retrieval
failure alone cannot satisfy this assertion. The two changed financial
constructors were also requalified on Studionet. Current initial-state reads and
the expanded public-method coverage report are being refreshed.

Prior continuation evidence: all twenty then-current constructors and fifty
initial-state reads passed. The method ledger contains sixty accepted or expected
rejection scenarios across all twenty current sources. The read-only fee export
completed with one hundred finalized observations, and the official collector
built partial profiles for all twenty examples. Message-producing and recovery
branches remain outside that coverage.

The prior explicit coverage report accounted for eighty-one public methods, with no
method lacking a live observation. Escrow arbitration's accepted outcome now has
fresh evidence; Sports Bet resolution remains under qualification. The expanded
read sweep initially failed an Escrow buyer-address casing expectation. A direct
read established the checksum representation, the exact expected value was
corrected, and the selected rerun passed while preserving the other nineteen
template results. This is not a claim that every branch is covered.

System-appearance acceptance passed eighty checks across twenty routes at 320 and
1440 pixels, light/dark system preferences, preference changes and reloads,
selected keyboard focus stops, and main-content accessibility scans. No page
errors, horizontal overflow, or scanned axe violations were recorded. The sweep
used the preceding optimized preview; the subsequent environment-binding and
dialog-focus changes require their own browser evidence.

Wallet connection and transaction-review dialogs passed eight 320/1440 light/dark
axe scans. The expanded test initially found a missing Escape focus return.
After correction and rebuilding, cancellation returned focus to the launch button,
account/chain changes blocked submission, and wallet rejection left the package
retryable without a fabricated transaction. All four controlled-provider workflows
passed. They do not certify wallet vendors or mobile connectors.

The environment-binding continuation passed 273 automatic tests, with 64 opt-in
checks explicitly skipped, in a single-worker run. A preceding concurrent run
timed out during the wallet-schema setup import and is not acceptance evidence.
The optimized Next build passed compilation and type checking. Shared transaction
checks now bind application actions to the verified environment identity before
review, after review, and at the provider submission boundary. The actual browser
read succeeded before a simulated genesis change, then rejected the next read
before issuing a contract call. Live signed publishing, bound-environment lookup,
wrong-environment lookup isolation, stale-edit rejection, and name discovery passed.
The final Vinext build and Wrangler packaging dry run also passed without an
upload: 171 client assets, 8,713.89 KiB total, and 2,574.77 KiB gzip. Upstream
source-map, chunk, timing-label, and route-classification warnings remain.
The current optimized preview at `http://localhost:3012` includes both the
environment binding and focus-return corrections. No production application
was deployed.

The current-prompt free endpoint follow-up passed authenticated generation,
reported provider cost zero, and runtime schema validation. Its fresh artifact
passed seven isolated Python unit tests. The preceding artifacts remain archived;
this observation does not certify arbitrary generated contracts. No paid AI call
was added. The two-contribution top-up accounting follow-up passed 37 targeted
regressions and a read-only live recheck of retained cancellation, appeal, and
top-up identities. Aggregate consumption plus refunds equals the full contributed
deposit; the UI distinguishes the original reviewed deposit from transaction-wide
totals and makes no per-wallet refund attribution.

## Gate status

Latest verified follow-up: 267 automatic tests passed, with 64 opt-in checks
skipped. The locked audit reports zero vulnerabilities after a reviewed,
consumer-scoped Zod 4.6.7 update. The exact AppKit schemas matched 972 pre-update
fixtures with the patched validator; installed-consumer verification and seven
wallet regressions passed. Both application builds and Worker packaging passed
with the patched dependency. CI now blocks high and critical advisories.

The free generation preview passed the actual signed-session endpoint, returned a
schema-checked counter, reported zero provider cost, and passed eight isolated
generated tests. The broader repaired model evaluation passed 31 generated tests
across four tasks; earlier failures remain recorded. Free inference is rejected
if its live price becomes nonzero and has no paid fallback. No recurring paid
budget is configured. See AI_MODEL_EVALUATION.md for its qualification limits.

The expanded host suite passed 26 tests, including disagreement and malformed
results across 18 nondeterministic methods and retrieval failures across nine
source-reading examples. Story, Persona, Knowledge Base, Web Aggregator, and
Fact Checker passed their selected live methods. Actual failures identified
creative-equivalence defects and an unusable GitHub HTML input. Revised source
must pass new constructor/method checks; prior receipts remain bound to old bytes.
The current public-method matrix remains in progress.

The public-schema restore drill was repeated after application publishing was
added: 19 tables and 6,625 snapshot rows restored with matching digests, browser
grants, and RLS. This remains an isolated application-data restore, not a managed
provider or production restoration.

Earlier verified follow-up: 244 automatic tests passed, with 62 opt-in checks
skipped. The corrected host harness passed 22 source-bound checks, and all forty
current template/runtime schema pairs passed. Next production compilation and
type checking passed. Vinext compilation and a Wrangler dry run passed without
upload: 170 client assets, 8,654.22 KiB total, and 2,556.09 KiB gzip. The
source-grounded oracle passed its actual accepted write, answer read-back, and two
rejection scenarios. All twenty current sources now have accepted finalized
constructor evidence; 31 selected live method scenarios passed across eight
templates. Earlier hashes do not carry their evidence forward. Complete public
method and adversarial branch coverage remains open.

The receipt audit completed for 333 references, including all 261 successful
database records, without unavailable receipts or contradictory database claims.
The actual undetermined fixture passed server and browser recovery checks,
including reload and four viewport/theme accessibility scans. Typography passed
on twenty routes, including native controls and file-selection buttons. The
current preview is `http://localhost:3012`; no production application was deployed.

A real Discover search, navigation into the existing package, runtime read, write
connection boundary, and empty method search passed on desktop and mobile. Four
populated light/dark accessibility scans passed. This followed a reproducible hosted
RPC address-casing mismatch: checksum normalization now lets lowercase stored
addresses resolve correctly. No database address rewrite or new chain submission
was needed for that journey.

| Gate | Evidence | Disposition |
| --- | --- | --- |
| G-01 Dependencies | Compatible parent updates, Wagmi migration, patched leaves, and reviewed consumer-scoped Zod update; 972 compatibility fixtures, installed checks, zero locked audit findings, and both application builds | Remediated without a risk exception. CI blocks high/critical findings. Re-run the audit before release; wallet workflows remain in G-04 |
| G-03 Public IC nodes | Bradbury Phase 3 L2 identity and AddressManager verified; L2 rejects required `gen_*` methods; no qualified public IC URL found in reviewed sources | Excluded from enabled write scope. Bradbury/Clarke writes remain unavailable until qualified |
| G-04 Wallet/recovery | Dedicated Studionet account passed deploy, write, read-back, expected execution failure, and resumed tracking; unit coverage includes signature rejection, fee changes, interrupted tracking, and settlement revert | Funded basic lifecycle, real relay pairing/reload/disconnect, and actual cancellation/top-up/appeal envelope settlement passed. Native MetaMask funded action and physical iPhone acceptance remain open; controlled insufficient-balance/network-reset checks do not certify vendor behavior |
| G-05 Fee profiles | Live estimation, bounded profile import, basic Studio v2 settled accounting, and official partial profiles from current-source finalized receipts | Constructors and selected method observations are recorded with historical-source exclusions. Accepted message delivery, duplicate-marker idempotence, and recovery deposit increments have separate evidence. Exact aggregate consumption/refund accounting also passed for the observed two-contribution top-up, with totals reconciling to the funded deposit. Exhaustive branch and appeal-bond payout accounting remain open; seed allocations are not minimum measured time |
| G-06 Interface | Reference-based landing page and migrated application, administration, handoff, editorial, legal, metadata, and error surfaces; shared light/dark/system appearance | Route/theme/system, selected keyboard, 28 deliberate failure-state, and review-boundary checks passed. Actual funded vendor action and physical mobile acceptance remain open. Automated scans do not establish exhaustive accessibility or production performance |
| G-07 Operations | One live Cloudflare schedule and an earlier code rollback drill; updated 19-table public-schema snapshot restored into isolated Postgres with matching row digests, RLS, and browser grants | Previous Vercel scheduler absence, hosting configuration restoration, and managed-provider recovery remain unverified. No production application deployment or hosted restore performed |

## Funded Studionet evidence

The disposable test account is `0x95ee422a194B2aD0E493Ed1E3AecB94f8a034dDc`.
Its key remains in ignored local qualification storage and is never part of the
repository or test output. The official Python SDK funded 10 test GEN. The opt-in
test uses a reviewed per-action maximum of 1 test GEN and no user wallet account.

Successful qualification on 9 December:

- Latest deployment transaction:
  `0x9261d7189e8befd7fab6b91678c610c6a4e390105e23aa6571fddae6486777de`.
- Latest successful write:
  `0x3dc10c943530ef8d6af4a68aed2200bd5752f857191a9d03b95190302511d9ae`.
  The settled receipt reports 78,628,250,000,823 wei consumed and
  2,286,931,750,017,606 wei refunded. Their sum equals the reviewed protocol deposit.
  These are observed test GEN protocol amounts, excluding wallet gas.
- The fixture accepts a write, returns the written value, deliberately raises an
  execution error, and preserves transaction identity when tracking resumes.
- Detailed public hashes and observed records are in ignored
  `.qualification/funded-qualification.json`; the runnable opt-in test is
  `tests/funded-studionet.test.ts`. It is not run by ordinary `npm test`.

An earlier low-budget attempt failed with `out_of storage`. A deliberately invalid
time allocation reverted at settlement before consensus. These observations led
to correct failed/unresolved classification and a regression test for settlement
reverts. Neither failure is presented as a successful deployment.

The successful seed uses live-policy-derived budget headroom and valid time
allocations. It has not been measured across expensive branches or message calls.
It must not be published as a production fee recommendation.

## Operational evidence boundaries

Cloudflare schedule, settings, and deployment history were inspected using the
authenticated CLI and read-only API requests. Only binding names and operational
metadata were retained; secret values were not fetched or printed. Existing
encrypted credential storage was not manually decrypted.

Vercel CLI authentication was unavailable. The existence of a disconnected legacy
project does not establish whether its scheduler is active. Confirm the old
scheduler separately before closing G-07. A code rollback record does not prove
database backup restoration or justify rolling back already submitted blockchain
actions.

## Design verification

### Phase 5, 6, and 7 follow-up

The current implementation and its qualification limits are recorded in
PHASES_5_6_7.md. Forty exact-source template schemas passed, twenty-one host-mock
behavior checks passed, and all twenty constructors finalized on Studionet.
Constructor success does not certify public-method branches or measured fee
profiles. Three additive hosted migrations are applied and fourteen isolated
database checks passed. The subsequent full hosted advisor report completed; its
missing receipt foreign-key index was fixed with a fourth additive migration. No
error or warning findings remain in that report. See PHASE_6_RECORDS_ACCEPTANCE.md
for informational findings, all 444 legacy-row outcomes and preservation, public
operations access, EOA/EIP-1271 checks, and the application-data restore scope.

The one-time generation evaluation retained USD 0.4964352 of reservations against
the USD 0.50 cap. Both generated test artifacts failed isolated execution; generator
quality is not certified. No recurring production generation budget is configured.
The audit at that earlier checkpoint contained eleven high entries. The reviewed
Zod remediation above subsequently reduced the current locked audit to zero.

The package follow-up passed 238 automatic tests, with 59 opt-in tests
skipped. Type checking, lint, copy and credential scans, template-source consistency,
Next and Vinext production builds, and Wrangler packaging passed. The dry run
uploaded nothing; its artifact measured 8,644.46 KiB total and 2,552.76 KiB gzip,
with 170 client asset files. Later source changes require their own validation.

The canonical package fixture passed both runtime schema checks and actual
Studionet constructor, view, and write execution, preserving exact archive bytes
and fee identity. Populated package browser checks passed four viewport/theme
accessibility scans. Controlled injected-provider checks passed cancellation,
account and network changes during review, and wallet rejection. These use actual
runtime and fee reads but cannot sign or broadcast; wallet vendors remain unqualified.

Twenty routes passed rendered typography checks with the approved self-hosted
families, including the package and guide pages. Font inheritance for native file
selection controls is now explicit and included in the typography check.

An actual content-oracle evidence query failed after its input rejection branches
passed. Its leader traceback identified JSON parsing of a text-format model
response. That receipt is retained as a failure. Structured JSON response handling
is being requalified against the VM; neither the old nor revised nondeterministic
branch is certified by the earlier constructor evidence.

The structured-response revision finalized but returned an answer that failed the
independently specified source-purpose assertion. Inspection identified misuse of
the non-comparative helper: its input callback was generating an answer instead
of providing source evidence. A comparative revision is being tested. The first
revision's finalized status is not recorded as correct method behavior.

The comparative experiment exposed a separate integration defect: a receipt can
be finalized with a successful VM return while the SDK lifecycle outcome remains
undetermined. Its raw result was MAJORITY_DISAGREE, and storage was unchanged.
Browser tracking and both server admission adapters now require explicit accepted
consensus. Missing outcome evidence remains unresolved; older saved success claims
retain their identities and require a refresh. Thirty-eight focused regression
checks and an actual retained-receipt/server-adapter check passed. A read-only
audit completed for 333 distinct receipt references, including all 261 database
records marked successful. Every receipt was read and no database contradiction
was found. No hosted correction was necessary or made. Qualification observations
were refreshed without discarding failed attempts or deposit reservations.

Archive recovery passed in two isolated browser stores using the real canonical
package deployment and write. Imports discarded outcome, address, settlement,
and recovery claims; reload preserved identities; fresh RPC restored both outcomes
and exact consumed-plus-refunded deposit accounting. The application export was
imported in the second browser, and the package remained readable without a wallet
or source editing. No new chain submission was made in this browser check.

The optimized Next preview passed 72 route/viewport/theme checks across eighteen
cases, plus four protected-admin checks, with no recorded main-content axe findings,
horizontal overflow, or uncaught page errors. Selected keyboard, theme persistence,
archive, editor, failure, and administrator workflows passed. A real Studionet
read form returned the fixture's confirmed value 42 without wallet connection or
source editing. These checks do not establish complete keyboard coverage, real
connector signing/recovery, WCAG conformance, or production performance. G-06
therefore remains open for the remaining acceptance work.

The current landing and design-reference follow-up also passed twelve
viewport/appearance cases, eight explicit-theme axe scans, dialog Escape/focus
return, keyboard tab selection, mobile menu dismissal, and rendered-copy checks.

### Earlier design foundation baseline

The earlier foundation automatic suite passed 135 tests across 20 files; seven opt-in external
tests remain skipped by default. The dedicated funded Studionet test passed in its
separate run. Type checking, copy scanning, and credential-pattern scanning passed
after the foundation changes. Dependency remediation leaves 11 propagated high
audit entries, all in the AppKit/Zod family; no critical or moderate entries remain.

The current local preview is `http://localhost:3012`. The component reference is
`/design-system`. Screenshot fixtures and browser reports are stored under ignored
`.qualification/design`. The source design and its hash are recorded in
PHASE_2_DESIGN_FOUNDATION.md. Generated fixtures are review evidence, not a claim
that all application routes meet WCAG or production performance requirements.

The first complete browser pass covered 12 viewport/appearance combinations with
no page errors and eight explicit-theme accessibility scans. Contrast findings
were corrected and scans repeated on fresh documents to avoid stale style data.
The final graphics follow-up renders static previews immediately in reduced-motion
mode. The saved final report is the acceptance evidence for that revision.

Both foundation production builds passed: Next and Vinext/Cloudflare. Vinext retains
upstream source-map, chunk-size, and route-classification warnings; the build is
not a browser performance measurement. The Field Console controls, static previews,
reset behavior, and actual PNG downloads passed in WebGL and forced software
fallback. Their reports are in `.qualification/design/field-check.json`.

The foundation packaging dry run passed without uploading a Worker. It read
178 asset files and measured 8,464.03 KiB total upload, 2,501.67 KiB gzip. Those
numbers describe the generated artifact, not browser loading or Worker startup.
