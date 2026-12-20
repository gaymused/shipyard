# Durable checkpoint reference

Internal and inactive. The reference store reuses the settlement journal's atomic
compare-and-replace script against one fixed, preprovisioned key. Missing,
malformed, evicted or policy-mismatched records cannot initialize themselves.
The initial-value helper is offline provisioning only.

Acquisition is a separately qualified server dependency. Its observed candidate
must bind the expected policy digest, exact prior reference, current timestamp,
header and next reference. A digest is a drift guard, not authentication. The
store does not authenticate blockchain evidence, renew an old header's timestamp,
qualify governance, sign or enable payouts. The acquisition layer must enforce
underlying L1/L2 header freshness independently of this observation's age.

Concurrent writers use exact original record bytes. There is no automatic retry.
Unknown, malformed or lost write responses return unknown; read-only reconciliation
may inspect the retained revision and reference. Reads never renew age. Conflicts
at either identical L1 or L2 height invalidate the record without replacing the
original reference. Explicit emergency invalidation is sticky after persistence.
If invalidation loses a concurrent CAS, its conflict result is not proof of a
persisted pause: the caller must retain its external emergency stop until an
explicit reconciliation confirms durable invalidation.

The module cannot detect restoration of an older, structurally valid entire
database snapshot. Hosted service qualification therefore requires independently
retained last-seen reference/revision evidence, non-rollback storage and reviewed
restore reconciliation. Local CAS tests and client reconnection do not qualify
provider backups, crashes, durability guarantees or rollback integrity.

The injected store and acquisition transports must enforce bounded request
deadlines. This module does not cancel a storage operation already in progress.
A timed-out or failed write may have committed and must remain unknown until
explicit read-only reconciliation; deadline expiry never permits a resend.

No reset or automatic policy replacement exists. Out-of-band review and explicit
provisioning must preserve prior invalidation and historical evidence. Public
routes, signer activation and release remain separately disabled.
