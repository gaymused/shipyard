# SDK groundwork

Checked 2026-12-18. The private package in [packages/sdk](../packages/sdk/README.md)
provides bounded read-only network discovery and blockchain observation APIs.
The product discovery method projects the existing external faucet registry
through `/api/products`. Qualified execution routes are currently empty; every
execution capability remains unavailable. No separate provider registry is added.
It has no runtime dependency, signing flow, public package or production release.
This is Phase 7 groundwork alongside Phase 1 development, not Phase 7 acceptance.

Reproduce package build using
`node node_modules/typescript/bin/tsc -p packages/sdk/tsconfig.json` and regression
tests using `npm exec vitest run tests/shipyard-sdk.test.ts`. Native values remain
decimal base-unit strings. An observed endpoint response does not independently
qualify chain trust, Intelligent Contract execution or settlement.

Run `npm run --prefix packages/sdk verify:artifact` for an offline isolated
tarball consumer and loopback CLI test. Its synthetic response is not live RPC
evidence. No signing or external publication occurs.

The SDK intentionally consumes Shipyard's existing registry projection. It does
not add a competing network registry. Its two supported blockchain identifiers
validate the read protocol and never become SDK signing presets. Availability is
returned by the service; there is no automatic fallback from testnet to Mainnet.
The public observation route supports cross-origin credential-free GET requests
with durable per-client and shared quotas. Private routes use their existing
authorization and origin checks.
