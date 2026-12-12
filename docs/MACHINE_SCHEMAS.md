# Versioned machine-readable formats

Schemas describe the existing wire data. Their versioned URLs do not imply that
every response has a top-level `version` property. Runtime validators additionally
enforce semantic relationships, exact environment identity, aggregate byte limits,
unique method/argument names and current network capability.

| Schema | Applies to |
| --- | --- |
| `/schemas/application-presentation-v1.json` | The publisher `presentation` object inside `/api/applications` responses and immutable version 2 release configuration |
| `/schemas/template-v1.json` | Each item in `/api/templates` and the single-template response with `?id=...`; qualification may be null |
| `/schemas/interaction-result-v1.json` | The decoded version 1 handoff envelope, including pending or failed results retaining a transaction hash |
| `/schemas/write-verification-v1.json` | The request body for `/api/handoff/verify-write` |
| `/schemas/handoff-request-v2.json` | Registration requests sent to `/api/handoff/requests` |
| `/schemas/handoff-capability-v2.json` | Subsequent review, claim, completion and polling operations |

Publisher presentation fields remain claims. Schema-valid descriptions cannot
override runtime read/write permissions, payable value or fee review. Template
qualification belongs to its exact source hash; a missing qualification object
does not certify compatibility. Interaction results are transport receipts, not
independent evidence of execution. An unsuccessful envelope may retain a hash for
recovery, and a deployment can remain pending without a contract address.

Independent write expectations must come from the caller's retained original
intent, not from the returned envelope. See [registered handoff and independent
verification](REGISTERED_HANDOFF.md). No format requests a private key, signature,
seed phrase or secret-bearing extra field.

The schema qualification validates all twenty actual built-in template metadata
and source responses, supported publisher actions, pending/failed result envelopes,
and rejection of unsupported structural fields. It complements the runtime trust
boundary tests; it does not replace them.
