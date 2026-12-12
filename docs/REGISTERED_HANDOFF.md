# Registered wallet handoff

The recommended agent flow registers a bounded request with Shipyard, opens its
review page, and waits for a single-use public result. The user reviews the action,
fee deposit, transferred value, and environment before authorizing their own wallet.
An agent never receives a private key, seed phrase, or signing credential.

This flow is implemented and under release qualification. Live durable transport
concurrency has passed. Complete agent execution and independent outcome verification
remain acceptance requirements. A transport result must not be treated as proof of
successful execution.

## Register

Send a same-origin browser request or a server/CLI request without an Origin header:

```http
POST /api/handoff/requests
Content-Type: application/json
```

```json
{
  "operation": "register",
  "v": 2,
  "parameters": {
    "action": "write",
    "network": "studionet",
    "address": "0x1111111111111111111111111111111111111111",
    "method": "set_value",
    "args": "[\"Requested value\"]",
    "value": "0"
  }
}
```

The address and method above are placeholders. Use the actual deployment and its
runtime schema. `value` is decimal GEN transferred to the contract, separate from
the reviewed fee deposit and wallet gas. The browser validates the method and
arguments again before submission.

Supported actions are `deploy`, `write`, and `verify`. Deployment and source-matching
requests use the bounded encoded `source` and constructor-argument format documented
in the [wallet handoff reference](../plugins/shipyard/reference/wallet-handoff.md).
Those fields now belong in the registration body. Their maximum request size is
192 KiB; argument text is limited to 64 KiB. Browser source decompression applies
its own output limit. Do not put confidential data in a contract or transaction.

Hosted registration binds the current exact environment identity. A caller can
provide `environmentId` to require a previously observed identity; a mismatch is
rejected. The bound identity is retained in the private request and carried through
deploy/write fee review and source matching. A reset must not redirect an intent
to replacement state at the same address. Localnet callers must supply their own
locally observed identity because the hosted server cannot inspect their computer.

Registration returns status 201 and:

| Field | Purpose |
| --- | --- |
| `id` | Server-generated 256-bit request identity |
| `reviewUrl` | Browser URL with an identifier query and a private fragment capability |
| `reviewToken` | Capability to review and claim the action |
| `pollToken` | Independent capability to retrieve the result |
| `expiresAt` | Original expiry, at most ten minutes after registration |

Open `reviewUrl` in the user’s browser. Keep both capabilities private. Do not put
them in shared logs, analytics, support issues, repository files, or a URL shortener.
The browser keeps a review capability in tab session storage so a review can be
reloaded before it is claimed. The fragment is not sent in an HTTP request URL.

Registration does not execute anything. The API does not provide an agent signing
method. Redis is required; storage or durable rate-limit failure returns 503.
Machine-readable request definitions are published as
[`handoff-request-v2.json`](../public/schemas/handoff-request-v2.json) and
[`handoff-capability-v2.json`](../public/schemas/handoff-capability-v2.json).
Runtime environment readiness, decoded argument types, and callback restrictions
are checked by the server and review page in addition to structural validation.

## Review, claim, and complete

These operations are performed by the review page:

| Operation | Body fields | Result |
| --- | --- | --- |
| `review` | `id`, `token` set to the review capability | Bounded request and expiry while unclaimed |
| `claim` | `id`, `token` set to the review capability | One winning claim and a separate claim ticket |
| `complete` | `id`, `token` set to the claim ticket, `payload` | Stores one bounded public result |

Competing claims cannot both authorize an execution through this registration.
Claiming occurs before the wallet action. An interrupted claimed request cannot
simply be opened in another browser and executed again. Inspect its transaction
identity and the caller’s recovery record before preparing another request.

Completion removes the stored request payload and its review and claim capabilities.
The remaining result expires at the original deadline. Completing an action does
not extend retention.

## Retrieve once

The caller polls using a JSON body, keeping the capability out of the query string:

```json
{
  "operation": "poll",
  "id": "the-server-generated-request-id",
  "token": "the-independent-poll-capability"
}
```

A pending response has `status: "pending"`. A completed response has `status:
"result"`, a base64url public result `payload`, and a verification notice. The result
is atomically consumed. Subsequent polling, a wrong capability, or expiry returns
410. Back off between pending requests and respect 429 or 503 responses.

The envelope version remains 1. Strict validation allows only the documented
action, transaction and contract identifiers, environment, outcome flags, and
bounded public errors. Additional secret-bearing fields are rejected.

Independently verify the returned transaction against the selected environment,
its genesis and consensus identity, sender, target, calldata, transferred value,
execution result, accepted consensus outcome, and finality. Verify a returned source
match against the recorded deployment. A submitted or decided transaction is not
confirmed successful execution. Preserve pending identities for recovery.

## Independent write verification

`POST /api/handoff/verify-write` accepts version 1 original-intent checks for the
qualified Studio-net and Studio development-preview write representation. The
request format is [write-verification-v1.json](../public/schemas/write-verification-v1.json).
Send `v: 1`, the returned transaction `hash`, and an `expected` object containing
the original network, exact environment identity, sender, target `address`,
source SHA-256, exact encoded `calldata`, transferred `valueBaseUnits`, and
`maximumInitialDeposit`. Amounts are decimal strings in atomic GEN units.

Retain these expectations before opening wallet review. Do not derive them from
the returned envelope or copy the returned transaction's fields into expectations:
that would only compare the transaction with itself. Send no private key,
signature, seed phrase, review capability or polling capability to this endpoint.

The server reads current environment identity, the transaction and exact current
source bytes, then rechecks environment identity. It compares hash, sender, target,
calldata, transferred value and the deposit bound. Success requires protocol
finality and accepted execution. Pending, cancelled, mismatched, unavailable and
unsuccessful or unresolved finalized outcomes remain distinct. The response includes
the individual checks, observation time and a verification version.

This is a fresh server observation, not a cryptographic proof of historical source,
private validator reasoning or application business correctness. It does not bind
a transaction to a unique request nonce or establish that an otherwise matching
older transaction was newly signed for this handoff. Retain the actual submitted
hash and reconcile it before any retry. Other transaction layouts and deployment
or source-verification handoffs are not covered by this write endpoint.

Requests are bounded to 24 KiB and six per minute per client address, with durable
production rate limiting. Browser cross-origin requests are rejected; responses
are uncached. Verification does not sign, broadcast or mutate the contract.
An HTTP 200 can contain `unavailable` or a mismatch; check the result status and
all intended identity checks rather than treating HTTP success as execution success.

## Loopback and interrupted delivery

Registration can include an HTTP `callback` on `127.0.0.1`, `localhost`, or `[::1]`.
User information and fragments are rejected in callbacks. The caller should bind
only a short-lived loopback listener, validate the state, and stop listening after
consumption or expiry. A remote SSH machine’s loopback is not the user’s machine.

The registered result is stored before optional loopback delivery. If the callback
cannot be reached, the caller can poll with its separate capability. If result
storage fails, the page provides a manual public envelope. A lost callback or relay
receipt does not prove that no transaction was broadcast. Reconcile before retrying.

Legacy query-based manual and loopback requests remain supported for migration.
The older `/api/handoff/result` relay is rate-limited, uses atomic reads, and
advertises its successor. Its unregistered state does not provide the separate
capabilities of this flow. Move callers to registration before sending large or
sensitive request payloads.
