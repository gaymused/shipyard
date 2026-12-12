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
