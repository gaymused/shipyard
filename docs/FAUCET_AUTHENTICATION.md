# Managed faucet authentication and settlement

Status as of 2026-12-20: public payouts are disabled. The separately finalized controlled payout does not qualify public distribution. No new transaction is submitted by these changes.

GitHub OAuth is isolated from the existing Shipyard wallet session. Configure a dedicated OAuth application with no email or repository scopes. The callback is the exact HTTPS faucet origin followed by `/api/faucet/auth/callback`. OAuth state, browser binding, PKCE, five-minute expiry and single-use durable consumption are required. Only numeric GitHub user IDs from the authenticated provider response establish account identity. Accounts must be at least thirty days old.

Bind these values on the server only:

| Binding | Purpose |
| --- | --- |
| SHIPYARD_FAUCET_ORIGIN | Exact HTTPS origin, without a trailing slash |
| SHIPYARD_FAUCET_GITHUB_CLIENT_ID | Dedicated OAuth client |
| SHIPYARD_FAUCET_GITHUB_CLIENT_SECRET | OAuth token exchange |
| SHIPYARD_FAUCET_AUTH_SECRET | Dedicated session signing, at least 32 bytes |
| SHIPYARD_FAUCET_IDENTITY_SECRET | Separate stable identity HMAC key, at least 32 bytes and distinct from the session key |
| SHIPYARD_FAUCET_IP_SECRET | Separate privacy-preserving IP digest key, at least 32 bytes |
| FAUCET_TURNSTILE_SECRET | Server-side Cloudflare Siteverify secret |
| FAUCET_TURNSTILE_HOSTNAME | Exact allowed hostname; action is faucet-claim |

Never put secrets in NEXT_PUBLIC variables, source files, URLs, screenshots or chat. Bind through the authorized platform secret store. Session-key rotation revokes old sessions without changing account cooldown identity. Identity-key rotation requires an explicit ledger migration preserving account cooldowns or a disabled-claim retention procedure. Never silently change the identity key on a live service.

`/api/faucet/ownership` requires the existing authenticated EOA wallet and faucet GitHub session. A fresh exact-origin challenge binds account, wallet, request ID, chain 4221 and the registry genesis. Server-side Turnstile checks hostname, action, expiry and one-time durable token consumption. Successful verification retains a five-minute one-use record. Reservation authorization consumes that record against the same reservation request ID. Missing storage, drift or ambiguous consumption denies authorization; it never retries a payout.

`/api/faucet/history` derives identities from server sessions. It accepts no arbitrary wallet selector. History only reveals claims matching both current account and wallet. Cooldowns consider either identity, so switching one does not erase restrictions. Operator policy updates require an allowlisted EOA session, same-origin requests, durable quotas and audit records. The HTTP endpoint permits paused updates only.

The public allocation ledger preserves seven-day account and wallet cooldowns, daily count and amount, weekly amount, reserve obligations and unresolved payouts. The read-only settlement adapter binds each public request to a durable restricted-signer reservation. It independently validates the original signed transaction, chain, genesis, exact recipient and amount, reserved maximum fee, canonical receipt and account deltas. Recovery never signs or broadcasts. Missing or inconsistent evidence leaves the reservation unresolved.

The adapter requires an authenticated canonical reader and retained hosted signing journal. Local injected tests do not qualify those hosted dependencies. Public journal reads and ownership activation have separate disabled-by-default gates; no flag alone qualifies a payout service. Hosted isolation, restore, ingress and signer authorization must pass before any future public claim endpoint or execution activation.

The source-review branch intentionally excludes owner modifications. It is not the previously packaged owner-overlay production artifact and is not production release approval.
