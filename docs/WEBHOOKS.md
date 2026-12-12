# Workspace delivery notifications

Workspace publishers can register a receiver for release publication and recorded
terminal transaction events. Viewers can inspect receiver settings and recent
delivery history. The server verifies wallet sessions, requires same-origin
changes, and repeats current membership checks inside the database transaction.
Receiver registration does not replay earlier transactions or releases.

This feature uses a transactional outbox. Publishing a release or recording a
matching terminal transaction queues the event in the same database transaction.
Transaction matching uses the exact recorded environment and address of a
deployment in the workspace's releases. A record observed by Shipyard is not
proof that Shipyard has indexed every transaction on that network.

## Configure delivery

Delivery is disabled unless all these server settings are present:

| Setting | Purpose |
| --- | --- |
| `WEBHOOK_DELIVERY_ENABLED=true` | Explicitly enable registration and dispatch. |
| `WEBHOOK_ALLOWED_ORIGINS` | Comma-separated exact HTTPS receiver origins, at most twenty. |
| `WEBHOOK_ENCRYPTION_KEY` | A dedicated random 32-byte key in unpadded Base64url form. |
| `CRON_SECRET` | Authenticate the scheduled dispatch route. |

The operator must register receiver origins it controls or has reviewed for
outbound delivery. This list is a trust boundary: do not populate it directly
from untrusted user input. An origin includes its port. Receiver URLs cannot
contain credentials, query parameters, or fragments. Redirects are not followed.
TLS certificate and hostname verification remain enabled.

Use provider secret storage for encryption keys and scheduler authentication.
Do not expose these values through public environment variables or commit them.
Back up the encryption key using the service's documented secret recovery process.
Replacing it without handling existing subscriptions makes their secrets unreadable.

The configured production Worker has separate minute dispatch and daily analytics
schedules. Staging schedules remain disabled. A configuration file does not prove
that a remote scheduler has run; deployment and observed execution are separate
release gates. `GET /api/cron/webhooks` dispatches at most ten due deliveries and
prunes a bounded batch of expired history. It requires the scheduler bearer secret.
Do not enable another platform scheduler for the same work.

## Register a receiver

Open a workspace's **Delivery notifications** panel. Choose a receiver name,
registered HTTPS URL, and event types. The creation response displays a signing
secret once. Store it securely at the receiver before processing events. The
database stores an authenticated AES-GCM encryption of that secret, bound to the
workspace; list and history responses omit both plaintext and ciphertext.
If the one-time response is lost, remove that subscription and register a new one.

Supported types are `release.published`, `transaction.finalized`,
`transaction.failed`, and `transaction.cancelled`. Release payloads contain the
release and application IDs, label, source hash, deployment identity, and predecessor
when present. Transaction payloads contain the exact environment, transaction ID,
address, method when recorded, phase, and execution-success flag. Payloads omit
source code, workspace membership, validator reasoning, and credentials.

## Verify and process requests

Requests contain JSON with `version: 1`, `id`, `type`, `workspaceId`,
`occurredAt`, and `data`. `Shipyard-Delivery-Id` and `Idempotency-Key` contain the
same stable delivery ID. `Shipyard-Event` identifies the type.

`Shipyard-Signature` has the format `t=TIMESTAMP,v1=HEX_SIGNATURE`.
The signature is HMAC-SHA256 over the ASCII timestamp, a period, and the exact
request-body bytes. The HMAC key is the Base64url-decoded portion of the signing
secret after `whsec_`. Verify before parsing or transforming the body, reject
timestamps more than five minutes from the receiver clock, and keep clocks in sync.
The server helper [verifyWebhookSignature](../lib/webhooks/verify.ts) implements
these checks with Web Crypto. It does not process the event or supply deduplication.

After verification, validate the supported version, event type, workspace and
payload. Atomically reserve the delivery ID in durable receiver storage and apply
the business operation exactly once. Return a 2xx response after accepting the
event durably. Do not assume a timed-out request failed to reach the receiver.

## Retry, limits, and removal

Delivery is at least once. A lost acknowledgement can cause another request after
the receiver has processed the event. Retries retain the same delivery ID, with a
fresh timestamp and signature. Deliveries can arrive out of order. Receivers must
deduplicate and reconcile against current application state where ordering matters.

- Up to five active subscriptions per workspace.
- Up to one hundred new matching events per workspace per hour, with a visible
  cumulative suppression counter. Suppressed events are not automatically replayed.
- Up to five hundred queued or in-flight deliveries per workspace.
- Up to eight attempts during seven days. Delay starts at thirty seconds and
  increases exponentially up to one hour. A valid `Retry-After` can extend a delay
  up to twenty-four hours.
- HTTP 408, 425, 429, 5xx and unknown network outcomes are retryable. Other
  non-2xx responses, including redirects, stop automatic retries. A publisher can
  request another attempt while the age and attempt limits permit it.
- Each request has a six-second timeout. Workers lease records for ninety seconds;
  expired leases can be reclaimed, and stale completion tokens are rejected.

Pausing skips new matching events and stops claiming queued deliveries until
resumed. Removal clears the stored encrypted secret and cancels queued attempts.
A request already in flight cannot be recalled. Neither action retracts data that
was delivered previously. Receivers are responsible for their own retention.

The interface shows the latest one hundred deliveries. Delivery and attempt
history is retained for thirty days and removed by bounded scheduled cleanup.
Removed receiver settings are eligible for deletion after thirty days once their
delivery history has been pruned. Audit events remain under the workspace audit
retention policy. Cleanup depends on an observed functioning scheduler.

## Qualification

Run isolated database checks with:

```powershell
.qualification/venv/Scripts/python.exe scripts/qualify-records.py --phase8 --saved --receipts --webhooks
```

The opt-in HTTPS journey uses only an owned loopback receiver with a generated
certificate. It signs in with a disposable qualification wallet and publishes an
application release bound to an existing deployment. It does not broadcast a new
blockchain transaction or contact an external notification receiver. Its result
does not establish remote scheduler availability or production delivery acceptance.
