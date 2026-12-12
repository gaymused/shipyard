# Address indexing and coverage

Shipyard inspects transaction history for known recorded Studio-net and Studio
development-preview deployments. It does not claim complete ecosystem enumeration.
The address source is `sim_getTransactionsForAddress`, with one checksummed address.
Its returned list is unpaginated. Studio's synthetic block numbers and placeholder
block hashes are not used as conventional chain indexing cursors.

## Durable progress

`address_index_jobs` identifies each job by exact environment identity and address.
Seeding admits at most one hundred missing targets per batch, with five thousand
tracked targets overall. Public coverage includes the recorded-address count so
untracked targets do not disappear from the reported denominator.

One worker claims one target with a unique 180-second lease. An accepted snapshot
contains at most two thousand unique transaction hashes, within the RPC client's
1 MiB response bound. Invalid, oversized or unrelated history responses do not
produce truncated successful snapshots. A persistent cursor advances only after
independent evidence is stored or the inspected reference is explicitly excluded.
At most two transaction references are inspected per maintenance call.

Workers verify current environment identity before processing and before storing
observations. Existing deployment and write admission functions remain authoritative.
Discovery data cannot invent ownership, successful execution or source matching.
Stored observations and terminal receipt snapshots retain their existing idempotency
and lifecycle rules. Cancellation is recorded when supported evidence reports it.
Appeal eligibility and charges still require fresh protocol checks; address-history
membership alone establishes neither eligibility nor a successful appeal.

An interrupted lease can be claimed again. A stale token or cursor cannot checkpoint
newer progress. Evidence writes may be repeated after an interrupted checkpoint;
their existing idempotency prevents duplicate attribution. Missing evidence does
not silently advance the cursor. Exclusions are reported separately from observed
transactions and are not interpreted as successful or failed contract outcomes.

## Retry and refresh

Transient failures retain the current snapshot and cursor with exponential backoff,
bounded at six hours. Ten unsuccessful attempts block the target visibly. Unsupported
history, response limits and environment changes block immediately. Eligible blocked
jobs can be explicitly retried in batches of twenty-five after their delay; retrying
does not bypass environment or evidence verification.

Completing a snapshot schedules its next history refresh no earlier than one hour
later. The existing authoritative daily rollup requests one bounded indexing batch;
explicit maintenance can request more. Historical rollup requests with a date do
not invoke address indexing. This is a bounded fallback, not continuous observation
or a network-wide freshness guarantee. Production cadence and scheduler recovery
remain Phase 10 acceptance work. No second scheduler is introduced.

## Application surfaces

Discovery exposes **Index coverage and freshness**. Public
`GET /api/registry/coverage?network=studionet` reports aggregate tracked, recorded,
completed, active and blocked counts, latest and oldest completed timestamps,
oldest eligible work, processed/excluded counts, and explicit source limits.
Network aggregates can include retained earlier environment identities; a reset
does not merge their deployment evidence into the replacement environment.

The owner-authorized public administration page provides **Inspect one address
batch** and **Retry eligible blocked index jobs** through `/api/admin/records`.
These operations remain rate-limited. Neither accepts a caller-supplied RPC,
lease, cursor, arbitrary address or fabricated transaction evidence. Browser database
roles cannot read or alter indexing jobs or call their privileged functions.

Isolated qualification covers competing claims, stale checkpoints, cursor resume,
incomplete completion rejection, expired-lease recovery, invalid snapshots, resets,
and browser-role denial. The live bounded check processed two references and retained
one remaining snapshot item. It used existing deployments and submitted no blockchain
transaction. It does not qualify continuous scheduling or complete indexing.

Source constraints were checked against GenLayer Studio's
[RPC registrations](https://github.com/genlayerlabs/genlayer-studio/blob/main/backend/protocol_rpc/rpc_methods.py)
and [transaction processor](https://github.com/genlayerlabs/genlayer-studio/blob/main/backend/database_handler/transactions_processor.py).
