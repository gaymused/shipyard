# Phase 6 records acceptance

Status: Phase 6 records/security acceptance passed for the current enabled scope.
Observed 10 December 2026. This record covers the configured hosted database and
the local application preview. It does not declare all three phases complete or
claim a production application deployment.

## Consensus acceptance follow-up

A Phase 5 live probe exposed a receipt that was finalized with a successful VM
return but an undetermined lifecycle outcome and unchanged storage. The client
and both server evidence adapters now require explicit accepted consensus in
addition to the VM result. Missing outcome evidence remains unresolved; finalized
negative consensus is recorded as failure. New evidence JSON includes that outcome.

A read-only follow-up audited all 261 database references marked successful,
together with qualification receipts, for 333 distinct network/transaction
references. Every reference was read successfully and no database success claim
contradicted accepted consensus. No hosted row correction was required or made.
Local qualification observations were refreshed, retaining source identities,
failed attempts, and deposit reservations. The actual finalized-undetermined
fixture passed an independent server-adapter regression check. Browser records
that predate explicit consensus checks keep their identities and require a refresh.

## Public operations access

The owner explicitly requested that anyone with the URL can open `/admin`, view
analytics, and run supported maintenance actions without password or wallet sign-in.
The dashboard and APIs now implement that policy. The old password-login endpoint
returns HTTP 410 and creates no session. The logout compatibility endpoint can
still clear an earlier cookie. Wallet sign-in for personal application records,
source attribution, and generation remains separate.

Production analytics requests require durable rate limiting. Maintenance is limited
to five requests per minute per client key and supports only legacy reference
queueing and batches of two receipt checks. It cannot delete records, change source
versions, fabricate ownership, or bypass finalized successful receipt admission.
Browser access to the service-only database tables remains denied. The public
dashboard uses bounded server APIs; service credentials are never returned.

Public analytics include pseudonymous observation hashes and an address-to-hash
lookup. They must not be described as anonymous. The privacy page discloses this
access model. New events record a server-derived hash-configuration epoch. Changing
the configured salt would break identity continuity; historical hashes are not
rewritten or linked automatically. No salt change was performed.

The actual preview passed no-cookie access, missing-password-form, public analytics,
invalid maintenance action, and four dashboard accessibility/layout checks across
desktop/mobile and light/dark appearances. Earlier authenticated-admin checks
describe the previous policy and no longer govern acceptance.

Both supported maintenance APIs also returned HTTP 200 on the actual server with
no credentials. Queueing retained its no-proof classification. A reconciliation
batch reported two still-pending observations and no fabricated confirmations.

## Legacy reconciliation

The full scan accounted for 444 legacy contract rows. Before/after comparison
confirmed that every original row remained unchanged, including source and metadata.
Legacy flags and reputation counters were not used as proof.

| Environment | Legacy rows | Confirmed | Rejected | Unresolved |
| --- | ---: | ---: | ---: | ---: |
| Studionet | 354 | 258 | 96 | 0 |
| Bradbury | 89 | 0 | 0 | 89 |
| Asimov | 1 | 0 | 0 | 1 |
| Total | 444 | 258 | 96 | 90 |

Confirmed means independent finalized successful deployment evidence was read.
Rejected means finalized unsuccessful execution was observed. Neither classification
deletes or overwrites the legacy row. Bradbury lacks a qualified IC endpoint in
this configuration; Asimov remains historical. Their unresolved records are retained
and cannot contribute confirmed deployments or reputation. No endpoint was guessed.

The batch runner now permits at most four concurrent evidence checks. Failed
storage observations do not abort unrelated checks or invent terminal outcomes.
Reports distinguish confirmed, rejected, pending, and failed observations. Unit
checks exercise the concurrency ceiling, failed storage isolation, and invalid
batch sizes. The full live reconciliation check passed.

Reproduce intentionally against the configured hosted database:

```powershell
$env:SHIPYARD_RECONCILE_LEGACY = '1'
node node_modules/vitest/vitest.mjs run tests/legacy-reconciliation-live.test.ts --pool threads --maxWorkers 1
Remove-Item Env:SHIPYARD_RECONCILE_LEGACY
```

This command queues and reconciles evidence references. It is opt-in and does not
run during ordinary unit tests. Detailed observations and preservation snapshots
are retained in ignored qualification storage.

## Database advisors and access

The all-type, informational-level hosted advisor report completed. It identified
one missing index covering the deployment-to-receipt foreign key. Migration
`20261210100632_phase6_deployment_receipt_index.sql` added that index, passed isolated
database checks, and was applied with migration history recorded.

The subsequent report contained no error or warning findings and no unindexed
foreign-key finding. Eleven unused-index notices and eighteen RLS-without-policy
notices remain informational. Unused indexes are not removed from a newly exercised
workload solely because their counters are zero. RLS without browser policies is
intentional for the service-only access model; browser grants remain revoked.

Fourteen isolated integrity/concurrency checks passed after the index migration.
The local server also passed a real EOA nonce/signature/session/replay/logout check
using the dedicated qualification account. It did not submit a transaction or
spend provider funds.

Actual contract-wallet execution passed on an isolated local Anvil EVM. A deployed
EIP-1271 fixture rejected a non-owner signature and accepted its owner's signature
through the application verification handler. The resulting session identified
contract verification and the correct chain. Replay and an endpoint returning the
wrong chain ID were rejected. This does not certify mobile connectors, every wallet
implementation, counterfactual wallets, or EVM behavior on an untested public chain.
The fixture compiler is pinned to Solidity 0.8.28. Reproduce with
`scripts/qualify-contract-wallet.ps1`; the runner owns a loopback-only EVM process
and shuts it down after testing. It does not spend public-network funds.

## Consistent snapshot restoration

The restore drill exported one read-only repeatable-read snapshot of the hosted
public application schema. Its 18 tables and 6,473 rows were restored into a newly
created database inside the owned local Postgres 17 qualification container.
Per-table row counts and canonical row digests matched the exported snapshot.
RLS remained enabled, browser grants matched the source, and browser-role reads
returned no application rows. The disposable database was removed after checking.

The dump is retained only in ignored local qualification storage. Reproduce with
`scripts/qualify-records-restore.py`. Hosted credentials and provider role powers
are not copied into the restore target. Required provider role names are represented
by local NOLOGIN roles so ACLs can be restored and checked. Earlier attempts exposed
default-schema and ACL-role prerequisites; these are now handled explicitly.

This proves application-schema/data restoration into isolated Postgres. It excludes
managed Auth and Storage, hosting configuration, credentials, a provider-managed
point-in-time restore, and the old Vercel scheduler. Those operational scopes remain
separate release evidence and are not inferred from this drill.

## Remaining acceptance work

- Finish the remaining Phase 5 and Phase 7 criteria in the authorized order.

The follow-up automatic regression passed 218 tests across 43 files; 55 opt-in
tests in nine files were skipped. The live legacy, EOA, deployed EIP-1271, restore,
and public-operations checks above ran separately. Type checking, lint, copy and
credential scans, diff whitespace checks, and the updated Next build passed.
The public preview remains on port 3012. Cloudflare packaging will be repeated
after the remaining Phase 5 and Phase 7 changes; no new Worker was uploaded.

The ninety unresolved historical/public-network references do not justify invented
confirmation. They remain an explicit scope limitation until independent evidence
becomes available.
