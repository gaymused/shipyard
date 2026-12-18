# Shipyard read-only SDK development package

Version 0.1.0-dev.0. Local, private and unpublished. The public package name has
not been reserved or verified. No installation from a public package registry is
available through this work.

Build from the repository root with
`node node_modules/typescript/bin/tsc -p packages/sdk/tsconfig.json`.
Output includes ESM JavaScript and declarations under the ignored `dist` folder.
No runtime dependencies or root workspace migration are needed. Requires native
Fetch, AbortSignal.timeout, Web Streams and bigint (Node 22.13+ or equivalent
modern browser). Import the built `packages/sdk/dist/index.js` locally.

Run `node packages/sdk/examples/network-read.mjs http://localhost:3000 genlayer-testnet`
against a compatible preview. Append a public address for a balance read.
`npm --prefix packages/sdk run verify:artifact` builds and packs offline, verifies
the package contents and exercises the installed example against a loopback server.

```ts
import { createShipyardClient } from './packages/sdk/dist/index.js'
const client = createShipyardClient({ baseUrl: 'http://localhost:3000' })
const catalog = await client.networks()
const observation = await client.readBlockchain(
  'genlayer-testnet',
  '0x1111111111111111111111111111111111111111'
)
// Exact base-unit string; use BigInt rather than Number.
const atomicBalance = BigInt(observation.balanceBaseUnits!)
```

The example address is a public read input, not an owned wallet or evidence of
funding. A running compatible local service and its configured durable quota
service are prerequisites. This example is not live operational qualification.

`networks()` returns validated, explicitly selected catalog fields.
When supplied by the service, `settlementCheckpoint` exposes the historical
settlement height, block hash, send root, observation date and confirmation
link. These references are discovery metadata. Current blockchain observations
still require their own freshness and provenance checks.
`products()` reads the existing external faucet directory and product capability
projection from `/api/products`. It makes no faucet claims or third-party API
calls. Provider restrictions and eligibility remain applicable, including any
prohibition on automated faucet use. No qualified route adapters are configured,
so `routes` is empty. A new executable route needs a versioned protocol and
independent SDK review; a server assertion alone cannot enable this client.
`requireExecution(capability)` always raises the stable `UNAVAILABLE` error for
known execution operations. Unknown capability names raise `INPUT`.
`readBlockchain(blockchain, address?)` requires a blockchain on every call;
there is no default network, fallback or hidden wallet switching. Responses are
observations with checked/expiry dates, not proofs of consensus or finality.
The client rejects expired observations, future timestamps beyond five seconds
and validity windows over thirty seconds. Consumers must still evaluate provenance
and any stricter freshness requirement for their purpose. Mainnet reads
do not enable signing. Missing infrastructure yields errors, never a fabricated
zero balance. The service enforces quotas and can return 429 or 503.

No authentication, private cookies, bearer tokens, wallets, signing, approval,
bridging, deployment or transfer method is exposed. All requests are GET with
credentials omitted and redirects rejected. Supply an explicit HTTPS origin or
HTTP loopback origin without credentials/path/query. Do not embed credentials in
the URL. Shipyard's public catalog and blockchain observation endpoints accept
credential-free browser reads from another origin. An address in a balance
lookup is sent to the service and its configured blockchain RPC. Custom fetch must
honor abort, credential and redirect options. Responses are limited to 256 KiB;
the configured timeout is 1 through 30000 ms, default 15000 ms.

Errors use `ShipyardError` codes CONFIGURATION, INPUT, TRANSPORT, HTTP, RESPONSE and UNAVAILABLE.
HTTP errors retain status, while upstream bodies and transport text are omitted.
Input, output identities and atomic values are checked at runtime. Unknown fields
are discarded. Never use this client to infer a trusted transaction authorization.

The `faucet`, `guardian`, `bridge`, `crossChain`, `interoperability` and `settlement`
modules expose `status()`. Each validates the current product catalog and returns
`availability: 'unavailable'`, `executionEnabled: false`, an explanation and
`provenance: 'validated-catalog-policy'`. This is SDK policy, not live provider
health, transaction status, an audit or operational qualification. Missing service
access throws the normal transport/HTTP error instead of inventing a status.
`faucet.directory()` returns the same validated external listings as `products()`.
There are no claim, quote, send, approval, sign, retry or settlement mutation
methods. Status never implies an executed transaction or live message delivery.

```ts
const bridge = await client.bridge.status()
// bridge.availability is 'unavailable'; no execution method is exposed.
const externalFaucets = await client.faucet.directory()
```

These additive interfaces preserve version 0.1.0-dev.0's existing methods and
require no migration. Executable interfaces remain unavailable until their
backing contracts and services are qualified. Breaking protocol changes require versioned
validators, tests and migration notes. Production publication, package contents,
provenance, compatibility and independent review remain separate release gates.

Run the built CLI with an explicit service origin and blockchain:

```sh
node packages/sdk/examples/network-read.mjs http://localhost:3000 genlayer-testnet
```

An optional third argument is a public wallet address for a balance read. The
command prints only the validated observation on success and a safe error code
on failure. It never requests a wallet or discovers credentials.

`npm run --prefix packages/sdk verify:artifact` builds, packs offline, installs
the local tarball in an isolated temporary consumer with scripts disabled, checks
the exact allowed package files and exercises the installed CLI against synthetic
loopback responses. This verifies package exports and runnable behavior, not live
network readiness. The temporary artifact is retained for inspection. Nothing is
published and no package-registry network request is needed.
