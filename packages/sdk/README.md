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
the URL. Browser applications need appropriate server CORS. Custom fetch must
honor abort, credential and redirect options. Responses are limited to 256 KiB;
the configured timeout is 1 through 30000 ms, default 15000 ms.

Errors use `ShipyardError` codes CONFIGURATION, INPUT, TRANSPORT, HTTP and RESPONSE.
HTTP errors retain status, while upstream bodies and transport text are omitted.
Input, output identities and atomic values are checked at runtime. Unknown fields
are discarded. Never use this client to infer a trusted transaction authorization.

Faucet, Guardian, bridge, cross-chain and interoperability SDK methods remain out
of scope until their backing contracts and services are qualified. They are not
fake methods that report success. Breaking protocol changes require versioned
validators, tests and migration notes. Production publication, package contents,
provenance, compatibility and independent review remain separate release gates.
