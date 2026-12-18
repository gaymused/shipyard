# Release operations and recovery

Updated 12 December 2026. This is an operator procedure. It does not establish
that a deployment, remote schedule, alert destination, or production acceptance
has been completed.

## Deployment identity

The source repository is [gaymused/shipyard](https://github.com/gaymused/shipyard).
The normal release targets are Cloudflare Workers `shipyard-staging` and
`shipyard-production`. Read-only deployment inspection found both existing Workers
in the account now selected by `wrangler.jsonc`. The other accessible account
returned Worker-not-found for the production name. Selecting an account explicitly
removes the non-interactive account-selection failure.

Keep deployment IDs, version IDs, the reviewed commit, generated configuration,
artifact checksums, and validation results together. Deployment inspection is
historical evidence; inspect the active configuration again immediately before
rollout. Never infer a deployed source revision from a local build.

## Schedules and partial failures

Production configuration declares a daily rollup at `10 0 * * *` UTC and webhook
dispatch at `* * * * *`. Staging declares neither. Both call protected application
routes in process on the canonical host. An anonymous request must receive 401.
Do not place the cron secret in a URL, shell argument, log, or support report.

The daily rollup stores one day's analytics, reconciles a bounded set of pending
records, applies configured retention, prunes private alerts, and runs one bounded
known-address index batch. A 200 response alone does not establish completion.
The Worker rejects an invalid completion record and marks an invocation failed
when any of those secondary tasks reports unavailable or unexpectedly skipped.
Nonzero reconciliation error counts and an index batch's returned failure reason
also fail the invocation. Legitimately pending transactions and an empty eligible
index queue do not. Already completed work stays recorded.
The message names the failed task without including its response or user data.

Enable provider error notifications for failed scheduled invocations and choose
their recipient before production acceptance. A thrown exception makes failure
observable; it does not configure a notification recipient. Check the provider's
actual schedule and execution history, including any legacy Vercel schedule.
Source configuration alone cannot establish that only one scheduler is running.

After an outage, inspect the failed task and restore its dependency. Re-run the
normal authenticated handler through the operator's protected environment, then
verify its completion record. Daily analytics upserts are date-bound. Index jobs
use leases and durable cursors; webhook deliveries use leases and idempotency.
Do not clear transaction evidence, restart cursors, or mark deliveries successful
to make a dashboard green. A historical `?date=` backfill skips indexing and
retention and is not a complete scheduler recovery test.

## Operational checks

| Signal | Evidence and response |
| --- | --- |
| Public service | Probe canonical routing, HTML rendering, TLS, and selected API reads. Record observed failures and latency. A local probe is not an uptime guarantee. |
| Private access | Check anonymous denial and two distinct signed users' isolation. Keep cookies and capabilities out of reports. |
| Index progress | Use `/api/registry/coverage?network=studionet`. Record tracked and known addresses, active/blocked snapshots, and last/oldest completion. No completed snapshot means freshness is unknown. |
| Pending transactions | Inspect bounded reconciliation results and exact environment identity. Pending does not mean failed, and a broadcast hash does not establish execution. |
| Notification delivery | Inspect queued, leased, failed, and terminal delivery evidence. Verify one owned HTTPS receiver, replay deduplication, and unsubscribe before enabling production delivery. |
| Database | Inspect provider growth, connection errors, migration history, RLS, and browser grants. Keep private reports, memberships, audit history, and receipts protected. |
| Provider costs | Review the provider's actual usage and the local AI budget ledger. Do not infer a zero bill from missing usage data or restart paid evaluations without an allowance. |
| Compatibility | Compare current SDK, runner, environment identity, exact source, and qualified examples. Disable unsupported writes until the relevant checks pass. |

Operational ownership, alert recipients, service objectives, and observation
duration remain release decisions. No person or monitoring service has been
assigned by assumption. Public administration remains accessible as requested;
that access does not grant private report text or moderator authority.

## Testnet beta incident triage

Open a restricted incident record when a trigger below is observed. Record UTC
time, affected environment and capability, the active release and configuration,
the last known good observation, and the first conflicting observation. Assign an
incident lead and an operator. Use the narrowest available containment, then verify
that new affected operations fail while safe observation and recovery still work.
If a selective control is unavailable, withhold the candidate or seek approval for
a protected release change or rollback. Only authorized operators may change hosted
configuration or deploy a rollback under the deployment policy.

Preserve the original transaction, message and delivery identifiers, chain and
deployment identities, block hashes, route versions, sanitized errors and audit
records that apply. Keep pending operations bound to their original identities.
Keep secrets, session tokens and user payloads out of the incident record. Give
affected users the scope, safe actions and confirmed facts through approved
channels. Receive sensitive reports through the private advisory process described
in [SECURITY.md](../SECURITY.md). Record the containment decision, evidence,
remediation, independent review and approval before reopening the capability.

| Incident and trigger | Immediate containment and recovery | Evidence to reactivate |
| --- | --- | --- |
| Key compromise: suspected exposure or unexpected signing, session, or webhook activity | Follow the session procedure below when relevant. Withdraw affected manual maintenance grants when the exposed authority has them. Pause affected webhook subscriptions and keep dispatch unscheduled. Coordinate credential revocation or rotation with the authorized owner or external issuer. | Prove old authority is rejected and replacement authority works only within its intended scope. Reconcile in-flight operations and check tenant isolation. |
| Malicious dependency: a confirmed advisory affects a reachable path, or reviewed source and artifact digests disagree | Withhold the affected artifact. If already deployed, seek approval to restore a known-good Worker and verify its matching configuration. Preserve the lockfile, package provenance and artifact identity for review. | Verify provenance and integrity of the corrected locked dependency and rebuilt artifact. Run focused regressions, dependency review and isolated build checks. |
| RPC outage or compromise: repeated verification failures, sync lag, or disagreement about chain, genesis, deployment, runtime or receipts | Withhold new operations through the affected endpoint. Keep reads that rely on it unverified when trustworthy evidence is unavailable. Preserve the original deployment and pending transaction IDs. Qualify any allowed replacement independently before use. | Obtain fresh identity, code, synchronization, read and receipt observations and independent source agreement for the affected capability. |
| Bridge incident: route, expected destination or amount, provider, or contract evidence no longer matches | Keep the current empty executable route inventory in place. For any future qualified route, block initiation through Guardian once the emergency policy is wired and verified in the operating environment. Preserve original transfer identity and continue safe read-only observation. A protocol-level pause belongs to the external operator. | Requalify route, contract, and provider evidence, compare source and destination observations, and prove pending recovery works during initiation denial. |
| Contract upgrade: runtime, implementation, controller, or deployment fingerprint changes | Mark the previous evidence stale. Hold new operations on the affected deployment, retaining historical records and safe observations. An externally controlled contract upgrade requires its operator's evidence. | Verify the new implementation and upgrade authority against independent evidence. Recheck compatible SDK, ABI, read, and lifecycle behavior before reopening the affected capability. |
| Wrong transaction: reviewed destination, chain, account, amount, calldata, or intent differs from the wallet request or submitted transaction | Cancel before signing when possible. After broadcast, preserve the original hash and reviewed intent, withhold retries and inspect the original receipt. Roll back the affected interface through the protected release process if a release caused the mismatch. | Demonstrate denial of mismatched proposals in isolated regression tests. Reconcile outstanding records against exact intent and the observed chain outcome. |
| Faucet abuse: abuse report, unexplained depletion, or verified eligibility or destination drift | Keep managed Shipyard claims disabled. Hold any candidate containing an unsafe provider entry and remove or correct the link through the reviewed release process. Report provider-side abuse through the provider's authorized channel. | Verify the provider's official destination, current terms and eligibility. Managed claims additionally require authorized allocation, durable limits and isolated abuse regressions. |
| Data exposure: protected data appears outside its authorized tenant, output or channel | Pause affected webhook subscriptions where applicable. Withdraw relevant grants or obtain an authorized denial or rollback for the affected entry point. Preserve access logs without copying exposed content into incident records. Coordinate credential changes and affected-user communication. | Reproduce the former access safely with two isolated identities and confirm server and database denial. Verify safe response and logging behavior and account for any outstanding deliveries. |
| Replay: the same authenticated intent or delivery produces duplicate effects, or recorded IDs conflict | Pause an affected webhook subscription and stop manual retries. Use the receiver's durable delivery deduplication when applicable. Keep live cross-chain relaying disabled while it remains unqualified. Preserve IDs, timestamps and outcome records for reconciliation. | Verify duplicate and conflicting submissions fail safely with durable storage, concurrent requests and restarts. Confirm recovery observes original work without resubmitting it. |
| Settlement inconsistency: evidence disagrees across chains, a reorg invalidates a confirmation, or destination proof disappears | Retain the original route, provider, message and transaction identities. Hold affected initiation or retries, keep settlement pending or unavailable as evidence allows, and continue independent observation. | Verify canonical source finality and independent destination proof for the original identity. Exercise invalidation and recovery while initiation remains disabled. |

The [isolated recovery drill](../tests/incident-recovery-drill.test.ts) covers
Guardian policy denial, continued observation, reorg invalidation and recovery of
the original operation with synthetic fixtures. Its results cover local policy
and settlement behavior. Record separate drill results for the other scenarios
and actual operator controls before beta acceptance.

## Restoration and rollback

The current public-schema rehearsal restored 35 tables to a uniquely named local
Postgres database and matched exact row digests, RLS, and browser-role grants.
The hosted database was read only. This does not restore managed authentication,
storage objects, secrets, DNS, provider configuration, or a blockchain.

Before a production change, retain the prior Worker version and its compatible
configuration, and establish the hosted backup recovery point. Rehearse the
application and current schema together. Additive migrations are not automatically
reversed during a code rollback. Preserve applied migration files and inspect
compatibility before selecting an older Worker version. Never execute a blanket
database reset or delete records as a rollback shortcut.

After recovery, verify public links, retired-environment labels, session isolation,
exact deployment identities, scheduled completion, and notification delivery.
Record what was restored and what remains unavailable. Contract redeployment does
not transfer state or reverse an earlier transaction.

## Production acceptance

Use the guarded release commands in [deployment policy](DEPLOYMENT_POLICY.md).
Complete staging acceptance before a separately reviewed production rollout.
Keep outbound webhooks disabled until their receiver and signing configuration
are verified. Keep billing and unqualified campaigns disabled.

The owner closed Phase 7 and moved physical mobile verification to production.
Verify MetaMask Mobile and Zerion on the final origin, the wallet directory and
desktop QR flow, connection restoration, a read, and any separately authorized
reviewed write. Do not reopen the old temporary-domain investigation without a
new observed failure. Record real task completion, publisher use, return use,
transaction outcomes, and support needs without counting automated fixtures as
customers.
