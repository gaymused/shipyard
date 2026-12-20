# Shipyard source review implementation and qualification evidence

| Source commit | Verified scope |
| --- | --- |
| `aa29d6fa1fb7ac49c8b66996e8d3046dd2c2ca65` | 727 Vitest cases passed and 79 skipped. Two separately enabled public blockchain read tests passed. Optimized Next and Worker builds, Wrangler dry run, product browser checks and private SDK artifact verification passed in the isolated candidate. This earlier compiled candidate preceded the changes below. |
| `3c4f583` | Shared-chain and deployment-node block observations bracket registry reads. Exact deployment fingerprint and reorganization mismatch tests pass. This corroborates deployment identity without attesting a remote runtime. |
| `d67eadb54ae0c222b89993caa2e188edf6fef23f` | Fixed-beneficiary managed test faucet policy and receipt accounting. Combined final focused run passed 62 cases across five files. Typecheck, scoped lint, copy and credential-source checks passed. Independent code review rechecked the changes. |

Implementation paths include `lib/genlayer/chains.ts`, `lib/genlayer/capabilities.ts`, `lib/genlayer/blockchain-read.ts`, `lib/faucets/managed-claims.ts`, `lib/faucets/restricted-signer.ts` and `lib/faucets/native-claim-receipt.ts`. The broader [capability matrix](../CAPABILITIES.md) records public status and historical evidence. Mainnet balances remain read-only. The historical checkpoint `0xc0f7` is corroborated by the [Ethereum settlement confirmation](https://etherscan.io/tx/0x8b56a5372aee575e55dd02bae610c0b91fa16af5422c0403b12328c0a51d09f6).

Focused reproduction from an installed checkout:

```text
npx vitest run tests/network-capabilities.test.ts tests/blockchain-checkpoint.test.ts tests/faucet-managed-claims.test.ts tests/faucet-restricted-signer.test.ts tests/faucet-native-claim-receipt.test.ts --pool=threads --maxWorkers=1
npx tsc --noEmit --incremental false
npm run check:copy
npm run check:secrets
```

The earlier complete candidate contained an owner working-tree overlay excluded from this review branch. Its evidence applies to that tested source manifest. The review branch adds documentation and does not claim a fresh full build or hosted qualification.

An additional isolated temporary free-tier hosted Redis qualification exercised the existing strict signing journal with synthetic records. Sixteen competing compare-and-set attempts produced one accepted transition and fifteen conflicts. The original hash, pause behavior, reconnect persistence and aggregate cap checks passed. The database expires and was never used for actual funds, production credentials or a live signing journal. Hosted provider restart and restore, a complete hosted admission run, and durable production-grade qualification remain open. The separately authorized faucet test has received its designated test reserve. Signing, finality and settlement evidence remain subject to independent qualification.

On 2026-12-20 the isolated funded faucet canary passed identity, claimant authorization, durable local reservation and fee preflight. The restricted signer stopped before broadcast when a canonical zero priority fee was decoded as absent. The original journal remains paused and locked; no raw transaction or original transaction hash was persisted. Follow-up canonical balances and nonce were unchanged. The reviewed source fix validates canonical signed RLP, including the integer-zero representation, and rejects malformed priority fee, calldata and access-list encodings. Forty-nine focused tests and copy/credential checks passed. No finalized payout or live faucet qualification is claimed. Public managed claims remain disabled.

Full regression against the corresponding local engineering candidate and preserved owner overlay: 745 passed, 79 skipped, 0 failed across 153 test files. The reviewed source branch excludes the owner overlay and therefore does not claim an identical build artifact.

Current controlled managed payout is finalized and reconciled after durable local restart. Duplicate, account/recipient cooldown and allocation quota denials passed. Criterion 2.4 passes within that controlled scope. New public faucet logic is partial and disabled. Full local candidate including a preserved owner overlay passed 763 tests with 79 skipped, zero failures. The clean review branch excludes that overlay and requires separate remote verification. Production-target packaging dry run and local ingress rehearsal passed; no deployment is authorized. OAuth, Turnstile, hosted isolation/restore and public signer binding remain open.


## Authentication and recovery integration checkpoint, 2026-12-20

Engineering source344b0fc, c922575 and f66202d added dedicated GitHub OAuth with PKCE and durable revocable sessions; stable immutable-account HMAC independent from session-secret rotation; server Turnstile verification and replay consumption; authenticated EOA ownership challenges; one-use durable ownership admission bound to the reservation ID; private personal history; paused-only audited operator policy changes; and read-only settlement integration with the restricted signer journal and canonical native receipt verifier. Independent internal source reviewers checked the authorization, identity rotation and settlement boundaries. This is not a professional external security audit.

Exact local candidate including the preserved owner overlay:830 tests passed,79 skipped,0failed across162 files (132 passing and30 skipped). Full typecheck, full lint, copy, credential-source checks and dependency audit passed; audit reported zero vulnerabilities. The independent settlement run passed29 cases. The clean source-review branch excludes the65 owner paths and does not inherit the overlay's exact test/build qualification. No new payout occurred.

Public payouts remain hard-disabled. OAuth provider registration, actual hosted Turnstile/browser validation, retained hosted signing journals, authenticated canonical reading, public reservation-to-signer activation, isolation and restore are still unqualified. Ownership verification is not payout authorization. The public UI shows unavailable statistics when the public ledger is not qualified, rather than fabricating zero distribution. The controlled criterion2.4 remains passed separately; original acceptance remains28passed/15blocked/0failed.

The prior63d55c7 owner-overlay production-target package and rollback evidence remain preserved. Current f66202d does not claim a fresh optimized Next/Worker artifact or browser pass. Local free storage is insufficient for a safely assumed new build. The manual build-only workflow was published on the review branch, but GitHub rejected dispatch with HTTP404 because it is absent from the default branch. GitHub requires workflow_dispatch registration on the default branch. Main was not changed. The workflow no longer depends on an excluded owner-overlay artifact script; packaging remains dry-run only.

The source-review branch is public and sanitized. Handoffs, confidential evidence, credentials and the owner overlay are excluded. Production release remains HOLD. No remote merge, deployment, package publication, Mainnet transaction or additional expenditure is authorized.


## Hosted continuation and clean-source CI, 2026-12-20

The initial actual manual GitHub run50632040925 tested clean review SHA96892bd0efc16ed5bc6120584d215dbb0e808009. It passed installation, audit, copy, secret scan and lint, then failed tests:775passed,79skipped,3failed and one suite could not load the untracked session-registry dependency. No failed assertion was suppressed. Job-wide staging variables caused the three production-host routing failures; those flags now apply only to build steps. Nine focused routing/workflow tests passed.

The owner explicitly authorized a reviewed copy of only lib/auth/session-registry.ts on this source-review branch. Approved SHA256f03bc32dd0049c5b78b23417dca37920e132d69eac383e9de322bf6cc41869d2; no credentials or confidential evidence were found in independent review. The original local file remains untracked and byte-identical, and the other64owner paths remain excluded. This inclusion resolves the incident-drill dependency. It does not establish production session revocation integration because the clean branch session issuer/reader does not yet call the registry.

Engineering source3306018and093a6b8adds read-only canonical receipt acquisition with fixed testnet identity, original transaction lookup, canonical block/account snapshots, two operator-qualified provider dependencies, matching checkpoints or verified lower ancestry, one shared15second deadline and completion-time freshness. Independent review found checkpoint disagreement and stale-completion issues; both were fixed, with16reader tests passing. Actual operator authentication remains a separate unqualified dependency.

Full local owner-overlay suite847passed/79skipped/0failed across164files; no clean-branch equivalence is implied. Existing isolated free Redis application-level restore into a distinct synthetic namespace retained the snapshot digest, emergency pause, unresolved reservation and authenticated history boundaries after reconnect. Eight concurrent reservations produced one acceptance. This is not provider backup/restore, crash evidence, Supabase RLS or live distribution.

Workflow-only registration and its environment-scope correction passed normal protected-branch review. No engineering application changes were merged into main. Public payouts, unqualified network signing, bridge transfers, live messaging, Mainnet execution and production release remain disabled. The original matrix remains28passed/15blocked/0failed.
