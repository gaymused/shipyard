# Reviewed wallet handoff

Use the version 2 registered request API for deploy, write and source-verification
handoffs. Source and arguments belong in a request body, not a browser query string.
The complete protocol is documented in [registered wallet handoff](../../../docs/REGISTERED_HANDOFF.md).
This describes repository behavior under release qualification. Check the selected
service's capabilities before sending a request; local implementation does not
establish production deployment.

## Prepare the original intent

Read `/api/networks`, choose a currently available environment, and retain its exact
environment identity. For writes, retain the original sender, target, runtime method
and typed arguments, exact encoded calldata, source hash, transferred GEN value and
maximum fee deposit before opening review. Do not derive expectations from a returned
transaction. Use the matching GenLayer SDK for current schema and read-only calls.

- `deploy`: supply `source` encoded with `lz-string`'s `compressToEncodedURIComponent`.
  Optional constructor `args` is an encoded JSON object of parameter names and values.
- `write`: supply `address`, `method`, optional plain JSON array `args`, and optional
  decimal GEN `value`. Write arguments are not LZString encoded.
- `verify`: supply `address`, encoded exact `source`, and optional `deployTx`.
  SIWE signs an authentication message; source verification is not a chain write.

Never supply keys, signatures, seed phrases or signing credentials. Public contract
source and arguments can still contain sensitive information; review them first.

## Register and open review

Send `POST /api/handoff/requests` with `operation: "register"`, `v: 2`, and a
`parameters` object containing the action's fields. Server/CLI callers omit the
Origin header; browsers must use the same origin. Request bodies are bounded to
192 KiB. The server generates independent 256-bit request, review and polling
capabilities, retained for at most ten minutes. Durable storage is required.

Registration returns `id`, `reviewUrl`, `reviewToken`, `pollToken`, and `expiresAt`.
Open the exact returned `reviewUrl` in the user's browser and present that clickable
link to the user. Its query contains only the request identifier; its fragment
contains the private review capability. Do not log or publish capabilities or use
URL shorteners. Do not construct a legacy source-bearing handoff URL.

The browser displays the request. The human initiates the operation, reviews fees
and transferred value, and approves their selected wallet. Never auto-click or
bypass review. Connecting a wallet and authenticating a session are separate steps.

## Retrieve and verify

Poll `POST /api/handoff/requests` with `operation: "poll"`, the request `id`, and
the independent `pollToken`. Back off between pending responses, respect rate limits,
and stop at expiry. A result is atomically consumed once. Decode its version 1
public envelope and require the retained request ID and action to match.

The envelope is a transport receipt. An `ok` flag or a submitted hash is not proof
of successful execution. Retain pending and unsuccessful transaction IDs. Verify
exact environment, sender, target, calldata, value, fee bounds, accepted execution
and protocol finality independently. For the qualified Studio write layout,
`POST /api/handoff/verify-write` provides a fresh read-only original-intent comparison.
Its full limits and request schema are in the registered handoff documentation.

For deployment, independently confirm the actual deployment transaction and exact
source; the write verification endpoint does not verify deployments. For source
matching, re-read the exact deployment's `/api/verify` evidence. Source matching,
recorded deployer attribution, compatibility and security review are distinct facts.

## Interrupted delivery and compatibility

A registered result is stored before optional HTTP loopback delivery. A callback
must use `127.0.0.1`, `localhost` or `[::1]`, without credentials or fragments.
Remote SSH loopback is not the user's local computer. Poll with the retained
polling capability when callback delivery fails. If result storage fails, preserve
the browser's manual public envelope and actual transaction ID for reconciliation.
A missing result does not establish that no transaction was broadcast. Never retry
a write solely because transport timed out.

Legacy query-based and `/api/handoff/result` transports remain compatibility inputs
for earlier callers. New callers use registration and independent capabilities.
The agent never receives the user's private key and never signs for the user.
