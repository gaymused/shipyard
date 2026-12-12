# Shipyard

Shipyard is an application for GenLayer Intelligent Contracts. It provides
contract authoring, wallet-based deployment, interaction, public discovery,
source verification, and transaction tracking.

The product is being developed into an application publishing and operations
platform. The [implementation plan](docs/SHIPYARD_IMPLEMENTATION_PLAN.md)
distinguishes implemented capabilities from planned work.

The [runtime compatibility record](docs/GENLAYER_RUNTIME_COMPATIBILITY.md) explains
the pinned executor, observed method-signature differences, and the distinction
between schema acceptance and verified behavior.

The [current design corrections](docs/DESIGN_CORRECTIONS_2026_12.md) describe the
verified typography reference, application navigation, Help and Status pages,
and local review scope. These changes remain subject to the publication hold.

## Current capabilities

- Upload or paste bounded Python source, prepare an AI draft when the generation
  service is configured, and inspect twenty versioned examples.
- Use the evaluated free generation preview with signed sessions, request limits,
  live zero-price checks, and no paid fallback. Paid models require an explicit
  recurring service budget. Every draft still requires review and behavior tests.
- Check contract schemas against the selected runtime before deployment.
- Inspect bounded multi-file ZIP packages, load runtime constructor fields, and
  review deployment against the exact archive bytes. Build links to the package
  workflow and its in-app guide.
- Review protocol fee deposits, transferred value, allocations, and price caps.
- Import a measured fee profile and choose funded appeal rounds.
- Submit through the connected wallet without sharing private keys.
- Track execution separately from protocol finalization.
- Retain submitted transaction IDs and settlement hashes for browser recovery.
- Read and write deployed contracts using runtime schemas.
- Check available cancellation, fee top-up, and appeal actions against current state.
- Browse contracts recorded through Shipyard and inspect source verification.
- Find applications by publisher-provided name, inspect independently labelled
  deployment facts, and use configured actions without editing Python. Recorded
  deployers can publish bounded names, descriptions, maintenance reports, and
  action labels in immutable presentation revisions.
- View receipt-backed deployer profiles, public deployment activity, and confirmed
  address history. Analytics events cannot establish these records.
- Export browser transaction references and review an archive before importing it.
  Imported outcomes remain unresolved until refreshed from RPC evidence.
- Share source, inspect differences, and compare deployments across environments.
- Use agent skills and a browser handoff for reviewed wallet actions.
- Inspect [index coverage and freshness](docs/ADDRESS_INDEX.md), filter publisher
  categories and maintenance status, and distinguish recorded successful writes
  from complete network activity or unique people.
- Submit [private application concerns](docs/COMMUNITY_REPORTS.md), review publisher
  replies, and preserve revision-protected history. Moderator authority requires an
  explicit operator assignment; allegations do not alter verified contract facts.
- Inspect [supported contract-NFT data](docs/REWARDS_AND_CAMPAIGNS.md) on request.
  Unsupported reward reads remain unavailable; no claim transaction is prepared.
- Save exact recorded deployments in private collections, watch server-recorded
  terminal outcomes, and manage bounded in-app alerts with unsubscribe controls.
- Create private wallet-owned workspaces, delegate editor or viewer access, and
  publish immutable application releases from source-matched deployments.
- Review saved application actions before publication. Configured releases preserve
  that revision's labels and input examples instead of loading later display edits.
- Download release manifests and exact source, compare a subsequent release with
  its predecessor, and inspect recent server-backed operations and audit history.
- Download [decision receipts](docs/DECISION_RECEIPTS.md) with exact bounded
  calldata and result bytes, qualified aggregate settlement fees, and explicit
  missing evidence. Original lifecycle records remain unchanged.
- Register [signed workspace webhooks](docs/WEBHOOKS.md) with approved receivers,
  durable delivery history, bounded retries, pause, and removal controls when the
  service is configured. Remote scheduler acceptance remains under qualification.
- Review [workspace operations](docs/WORKSPACE_OPERATIONS.md), inspect current
  deployment drift on request, track assigned incident reports, and export complete
  immutable history through bounded snapshot pages and continuation batches.
- Register short-lived agent requests with source and arguments outside the review
  query string. Review, claim, completion, and polling use separate capabilities.
  Result delivery is single use and does not substitute for transaction verification.
- Compare retained original write intent with fresh independent transaction evidence
  through the bounded Studio verification endpoint. See [registered handoff](docs/REGISTERED_HANDOFF.md)
  and [versioned schemas](docs/MACHINE_SCHEMAS.md).

The [Phases 8 through 10 implementation closeout](docs/PHASES_8_9_10_CLOSEOUT.md)
records delivered functionality, verification and retained launch requirements.
The application remains under review for corrections. Its premature production
publication was withdrawn at the owner's direction, and the previous production
version is restored. All implementation
changes remain available in this repository and the local preview. The
[12 December withdrawal record](docs/RELEASE_2026_12_12.md) retains the verification
history and remaining acceptance. Further publication requires explicit approval.
The approved landing page, shared application shell, and light/dark/system controls
are implemented. The registry is not a complete index of GenLayer. MetaMask Mobile
acceptance, live cross-environment deployment, sustained operational
monitoring, and genuine-use observation remain under qualification. Paid
generation, webhook delivery, and commercial offerings require their documented
configuration or supporting evidence before activation.

The [design foundation record](docs/PHASE_2_DESIGN_FOUNDATION.md) describes the
shared design; `/design-system` contains interactive controls and labeled product studies.

## Requirements

- Node.js 22.13.0 or newer, with a dependency-compatible release.
- npm and a compatible browser wallet for signing.
- A v0.6-compatible GenLayer environment.
- GEN where the selected environment charges fees or requires wallet gas.

Use `.nvmrc` to select the recorded baseline. Install the locked dependency set:

```sh
npm ci
cp .env.local.example .env.local
npm run dev
```

Open [localhost:3000](http://localhost:3000). Backend-dependent features require
the corresponding environment variables. Basic wallet operations do not require
the Supabase, Redis, or OpenRouter services.

Use `npm run dev -- --port 3012` when you need a different local port. WalletConnect
requires a configured Reown project and a secure browser context. Mobile access
uses an allowed HTTPS origin; another device cannot access your machine through
its own `localhost` address.

The standard wallet picker discovers installed EIP-6963 wallets and provides the
WalletConnect directory and QR flow. Individual wallets and GenLayer environments
still require compatibility checks. See the [current acceptance record](docs/PHASES_8_9_10.md)
for remaining relay, mobile-wallet, and domain-review gates.

## Environments

| Environment | Availability in Shipyard |
| --- | --- |
| Studionet | Default hosted environment. Identity and fee capabilities are checked before signing. |
| Studio development preview | Separate preview, chain ID 61997. State can reset. |
| Localnet | A compatible local Studio instance at `http://127.0.0.1:4000/api`, chain ID 61127. |
| Clarke | Requires `NEXT_PUBLIC_CLARKE_RPC_URL` pointing to a qualified Intelligent Contract node. |
| Bradbury | Requires `NEXT_PUBLIC_BRADBURY_RPC_URL` pointing to a qualified Phase 3 node. |
| Asimov | Historical access. New transactions are disabled. |

Clarke and Bradbury share wallet chain ID 4221 but have different consensus
deployments. A chain ID alone cannot verify the destination. The GenLayer L2
RPC handles standard Ethereum operations and cannot replace a node providing
Intelligent Contract methods.

The application derives environment information from
[`lib/genlayer/networks.ts`](lib/genlayer/networks.ts). Agents can query
`GET /api/networks` and request a hosted readiness check with `?check=studionet`.
Localnet readiness is checked from the user's browser, not the hosted server.

## Fees and transaction outcomes

Fees depend on the live environment. The protocol deposit is a maximum budget;
it is separate from transferred GEN and wallet gas. Network defaults are not a
measured profile of an arbitrary contract. Import a compatible `fee-profile.json`
when a contract requires measured execution or message allocations.

A submitted hash does not establish execution success. Shipyard requires a
successful execution result and finalization before marking the action complete.
An interrupted read remains unresolved and can be resumed in History. Do not
submit another deployment simply because confirmation was interrupted.

Recovery records are stored in the current browser. Clearing site storage removes
them. Confirmed deployment history is server-backed for the signed-in address;
  write observations can be synchronized manually after server-side receipt checks.
  Complete cross-device transaction recovery remains unqualified. Imported archives are
references and cannot assert successful execution or settlement accounting.
Consumed fees and refunds are shown only when available from the receipt adapter;
otherwise use the explorer's settlement details. Unknown amounts are not zero.

## Runtime compatibility

Shipyard pins `genlayer-js` 2.2.0. Runner manifests describe current executor and
legacy source compatibility. All twenty bundled examples now use the pinned
executor 0.4 source format. Both hosted environments have passed
read-only schema probes for the recorded single-file runners. This does not
certify every template's runtime behavior or financial correctness. Targeted host
mock checks are recorded separately from VM execution and fee measurement.

Canonical examples live in `contracts/examples/*.py`. After editing them, run
`node scripts/build-template-sources.mjs`. CI checks the generated browser bundle
against those files. Source-specific observations are retained in
`lib/genlayer/template-qualification.json`; changed source invalidates them.

Use the source syntax and runner together. Do not change a runner hash without
migrating and testing the corresponding source. The authoring validator accepts
current `import genlayer as gl` and `gl.contract.Contract` syntax. Schema checks
on the actual environment remain required.

## Configuration

See [`.env.local.example`](.env.local.example) for the complete configuration.

| Variables | Purpose |
| --- | --- |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | Public WalletConnect project identifier, set at build time. |
| `NEXT_PUBLIC_BRADBURY_RPC_URL`, `NEXT_PUBLIC_CLARKE_RPC_URL` | Public qualified node URLs, set at build time. Do not embed private credentials. |
| `OPENROUTER_API_KEY` | Server-side contract generation. |
| `GENERATION_DAILY_BUDGET_USD` | Explicit recurring daily generation budget. Blank disables paid generation. A one-time evaluation authorization does not set this value. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Server-side registry and data services. |
| `SESSION_SECRET` | Signed wallet sessions. Public administration does not require a session. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Shared rate limits, nonce replay protection, caching, and handoff relay. |
| `ANALYTICS_SALT` | Hashing of the dedicated analytics wallet field. |
| `ANALYTICS_RETENTION_DAYS` | Optional 90 to 3650-day raw-analytics retention target. Blank preserves existing events. Cleanup is bounded to 100 older events per scheduled run. |
| `CRON_SECRET` | Authentication for scheduled analytics rollups. |
| Administration access | `/admin`, analytics, and supported maintenance actions are public by owner choice. No password or wallet sign-in is required. |

Never prefix a server secret with `NEXT_PUBLIC_`. Supabase service-role access
bypasses RLS and must remain on the server. Analytics metadata requires its own
data controls; hashing a dedicated wallet field does not anonymize arbitrary
metadata.

## Validation

```sh
npm run check
npm run build
npm run build:vinext
```

`npm run typecheck` regenerates Next route types before checking TypeScript.
`npm run check:copy` checks owned source for unsupported dash punctuation.

The contract host-mock suite is also run in CI:

```sh
python -m unittest discover -s tests -p template_behavior.py -v
```

Those checks cover targeted behavior and source identity. They do not replace
GenVM execution or validator evidence. The isolated live contract-test tools are
pinned in `requirements-contract-tests.txt`; paid generation and chain submissions
remain opt-in and require their own retained budget records.

For optional, read-only hosted compatibility checks:

```powershell
$env:SHIPYARD_LIVE_RPC_TESTS = '1'
npm run test:rpc
```

These checks compile schemas and request fee quotes. They do not deploy or sign.
See the [phase implementation record](docs/PHASES_1_3_4.md) for validation,
remaining release checks, and dependency findings.

## Production operations

Cloudflare Workers is the recorded production host. Build environment selection
happens before compilation. The deployment wrapper checks that the generated
Worker matches the selected environment.

```sh
npm run deploy:staging
npm run deploy
```

Production deployment requires a clean `main` synchronized with `origin/main`.
It publishes to the configured `shipyard-production` Worker. Production traffic
and custom-domain configuration must remain consistent with
`https://genshipyard.com`.

Cloudflare production Cron declares daily analytics at `10 0 * * *` UTC and
webhook dispatch every minute. Production delivery requires its separate
configuration and acceptance checks. The Vercel
configuration no longer declares a competing schedule. Deployment and recovery
procedures are in [the deployment policy](docs/DEPLOYMENT_POLICY.md) and
[operations runbook](docs/OPERATIONS_RUNBOOK.md). Review the
[maintenance cadence](docs/MAINTENANCE.md) and
[current release evidence](docs/RELEASE_QUALIFICATION.md) before rollout.

## Development and security

Read [CONTRIBUTING.md](CONTRIBUTING.md) for professional commit and review
standards, and [SECURITY.md](SECURITY.md) for vulnerability reporting.
Do not post credentials or private user data in repository issues.

Shipyard uses the [MIT License](LICENSE).

## GenLayer references

- [Network configuration](https://docs.genlayer.com/developers/networks.md)
- [JavaScript SDK](https://docs.genlayer.com/api-references/genlayer-js)
- [Consensus migration](https://docs.genlayer.com/developers/consensus-v06-migration)
- [Fee profiling](https://docs.genlayer.com/developers/decentralized-applications/fee-profiling-and-estimation)
- [GenLayer Studio](https://studio.genlayer.com)
