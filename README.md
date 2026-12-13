# Shipyard

**Discover, use, publish, and operate GenLayer applications.**

[Open Shipyard](https://genshipyard.com) · [Help](https://genshipyard.com/help) · [Status](https://genshipyard.com/status) · [Documentation](docs/README.md) · [Issues](https://github.com/gaymused/shipyard/issues)

Shipyard turns GenLayer Intelligent Contracts into applications people can find and use. Users can inspect recorded deployments, read public methods, review wallet actions, save applications, and follow transaction outcomes. Builders can prepare source, deploy contracts, publish versioned releases, and manage operations in shared workspaces.

Production runs on **Cloudflare Workers**. The canonical repository is **gaymused/shipyard**. GenLayer supplies the protocol, SDK, and networks; Shipyard supplies application workflows around them. See [current status](docs/CURRENT_STATUS.md) for availability and limits.

## Choose your workflow

| Goal | Start here |
| --- | --- |
| Use a contract | [Discover](https://genshipyard.com/registry), inspect source and environment, then open its methods. |
| Deploy your first contract | Choose a [template](https://genshipyard.com/templates), then [deploy](https://genshipyard.com/deploy) after checking source, runtime schema, constructor fields, and fees. |
| Publish an application | Create a [workspace](https://genshipyard.com/workspaces), prepare a source-bound release, review its actions, and publish. |
| Resume an action | Open [Transactions](https://genshipyard.com/history) in the original browser and refresh its recorded identity. |
| Understand usage | Open [Analytics](https://genshipyard.com/admin) for activity, features, audience, and operations. |
| Integrate an agent | Use the [integration guide](https://genshipyard.com/skills) and [registered handoff](docs/REGISTERED_HANDOFF.md). |

## How it works

```mermaid
flowchart LR
    A[Discover] --> B[Inspect source and environment]
    B --> C[Read public methods]
    B --> D[Review action and fees]
    D --> E[Approve in your wallet]
    E --> F[Track execution and finality]
    F --> G[Save, watch, and return]
```

A wallet connection shares an address. A separate sign-in message establishes a session for private records. A transaction approval authorizes a blockchain action. Shipyard never asks for private keys or seed phrases.

```mermaid
flowchart LR
    A[Template, source, or package] --> B[Runtime schema]
    B --> C[Reviewed wallet deployment]
    C --> D[Independent receipt checks]
    D --> E[Source-matched deployment]
    E --> F[Immutable workspace release]
    F --> G[Receipts, incidents, and exports]
```

## Capabilities

- **Discovery and interaction:** publisher descriptions, categories, maintenance status, runtime methods, source matching, and reviewed actions. Coverage includes recorded deployments, not every contract on GenLayer.
- **Authoring:** twenty versioned Python examples, bounded source upload/paste, optional configured AI drafts, and inspected multi-file ZIP packages. Generated code and schema acceptance still require behavior testing.
- **Transactions:** protocol deposits, transferred value, wallet gas, submitted identities, browser recovery, execution, finalization, and supported cancellation, appeal, or top-up actions.
- **Publishing:** wallet-owned workspaces, editor/viewer membership, immutable source-bound releases, presentation revisions, exact-source downloads, and release comparisons.
- **Operations:** collections, watches, bounded in-app alerts, decision receipts, incidents, drift checks, exports, and configurable signed webhooks. Outbound webhook scheduling remains disabled pending configuration and qualification.
- **Community:** private concerns, publisher replies, and explicitly appointed moderators. Reports do not certify security or change verified deployment facts.
- **Agents:** read APIs, machine schemas, short-lived registered requests, browser review, wallet signing, and independent verification. A Claude Code plugin is included.
- **Analytics and appearance:** activity trends, page and feature usage, audience breakdowns, UTC activity patterns, CSV export, dedicated admin navigation, light/dark/system appearance, and saved font/size preferences. Original hero typography is preserved.

## Availability and limits

Features depend on configured services and qualified networks. A submitted hash does not establish successful execution or final settlement. Unknown fees and unavailable evidence remain explicit. Browser recovery records disappear when site storage is cleared. Server records have separate storage and authorization.

Private workspaces and saved items require signed wallet sessions. Aggregate analytics and supported maintenance intentionally require no sign-in. Public administration does not grant access to private concerns or moderator powers.

Reward inspection is **read only** on supporting deployments. No reward claim, shared payout wallet, active campaign, subscription, or billing flow is implemented. Unsupported lookups do not establish zero balances. See [reward compatibility](docs/REWARDS_AND_CAMPAIGNS.md).

Country, device, browser, and referral collection started with the analytics release. Historical fields remain unknown. Client events measure observations, not unique people or verified chain activity. See [analytics definitions](docs/USAGE_ANALYTICS.md).

## Run locally

Use Node.js 22.13.0 or newer compatible with the lockfile, npm, and a modern browser. `.nvmrc` records the baseline. Signing needs a compatible wallet; some networks require GEN.

```sh
npm ci
cp .env.local.example .env.local
npm run dev
```

On PowerShell, use `Copy-Item .env.local.example .env.local`. Open http://localhost:3000. Choose another port with `npm run dev -- --port 3013`.

Configure the services needed for your workflow. WalletConnect needs a Reown project with the intended origins allowed. A phone needs a reachable HTTPS origin; its own localhost cannot reach your development machine.

## Environments

| Environment | Support |
| --- | --- |
| Studionet | Default hosted development; identity, capabilities, and fees are checked before signing. |
| Studio development preview | Separate preview state, chain ID 61997; resets are possible. |
| Localnet | Compatible local Studio at `http://127.0.0.1:4000/api`, chain ID 61127. Health checks start after selection. |
| Clarke | Needs a qualified Intelligent Contract node in `NEXT_PUBLIC_CLARKE_RPC_URL`. |
| Bradbury | Needs a qualified Intelligent Contract node in `NEXT_PUBLIC_BRADBURY_RPC_URL`. |
| Asimov | Historical access; new writes are disabled. |

Clarke and Bradbury share wallet chain ID 4221 but use different consensus deployments. A standard L2 RPC cannot replace an Intelligent Contract node. [Network definitions](lib/genlayer/networks.ts) are authoritative. `GET /api/networks` exposes them; `?check=studionet` requests a hosted readiness check. Localnet checks run in the user's browser.

## Runtime and source

Shipyard pins `genlayer-js` 2.2.0. Runner manifests record executor/source compatibility. The twenty bundled examples use the pinned executor 0.4 format. Schema acceptance is separate from behavior, security, and measured fees. Consult [runtime compatibility](docs/GENLAYER_RUNTIME_COMPATIBILITY.md) before changing runners.

Canonical examples live in `contracts/examples/`. After editing them, run `node scripts/build-template-sources.mjs`. CI checks the browser bundle against those files. Source-specific observations are in `lib/genlayer/template-qualification.json`; changed source invalidates them. Never change a runner hash without migrating and testing its source.

## Configuration

[`.env.local.example`](.env.local.example) contains the full configuration. Public client values are set at build time. Never prefix server secrets with `NEXT_PUBLIC_`.

| Setting | Purpose |
| --- | --- |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | Public Reown project identifier. |
| `NEXT_PUBLIC_BRADBURY_RPC_URL`, `NEXT_PUBLIC_CLARKE_RPC_URL` | Public qualified node URLs; never embed private credentials. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Server records. Service-role access bypasses RLS and stays on the server. |
| `SESSION_SECRET` | Signed sessions for private features. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Shared limits, replay protection, caches, and relay. |
| `OPENROUTER_API_KEY` | Optional AI generation. Free preview availability is checked at runtime. |
| `GENERATION_DAILY_BUDGET_USD` | Explicit recurring paid generation budget. Blank disables paid generation; evaluation approval does not set it. |
| `ANALYTICS_SALT` | Hashing of the dedicated wallet attribution field. |
| `ANALYTICS_RETENTION_DAYS` | Optional 90 to 3650-day raw-event retention; blank preserves events. Cleanup is bounded. |
| `CRON_SECRET` | Protected scheduled handlers. |

## Architecture

```mermaid
flowchart TB
    UI[Next.js and React interface] --> Wallet[Reown, Wagmi, user wallet]
    UI --> API[Shipyard route handlers]
    UI --> RPC[Qualified GenLayer RPC]
    Wallet --> RPC
    API --> RPC
    API --> DB[Supabase records and access controls]
    API --> Redis[Redis limits, nonces, and relay]
    API --> AI[Optional OpenRouter generation]
    CF[Cloudflare Worker and daily Cron] --> API
```

| Directory | Responsibility |
| --- | --- |
| `app/` | Pages, API routes, metadata, and styles |
| `components/` | Application workflows and reusable controls |
| `lib/genlayer/` | Identity, compatibility, transactions, and evidence |
| `lib/analytics/` | Event validation, privacy, aggregation, and retention |
| `contracts/examples/` | Canonical templates |
| `plugins/shipyard/` | Claude Code integration skills |
| `supabase/` | Database migrations and access controls |
| `tests/` | Unit, integration, compatibility, and behavior checks |
| `docs/` | Guides, operations, and historical evidence |
| `scripts/` | Validation, packaging, build, and deployment |

## Validate changes

```sh
npm run check
npm run build
npm run build:vinext
python -m unittest discover -s tests -p template_behavior.py -v
```

CI checks dependencies, copy, secrets, generated source, behavior, lint, tests, types, Next.js, Workers, and deployment packaging. `npm run typecheck` regenerates route types. Copy checks reject em dashes in owned source.

For optional read-only RPC probes, set `SHIPYARD_LIVE_RPC_TESTS=1` and run `npm run test:rpc`. Submissions and paid generation need their own budgets and authorization. Mock tests do not substitute for live execution evidence.

## Deploy and operate

```sh
npm run deploy:staging
npm run deploy
```

Deploy only with publication authorization. Production requires clean `main` synchronized with `origin/main`. The wrapper selects Cloudflare's environment before compilation and checks the generated target. Production is `shipyard-production`, serving https://genshipyard.com; staging is `shipyard-staging`.

Production declares one daily Cron at **00:10 UTC**. Minute webhook dispatch is not scheduled. Secrets remain in the provider store. The repository has no Vercel deployment configuration. Historical migration records and external links are not active hosting configuration.

See [deployment policy](docs/DEPLOYMENT_POLICY.md), [operations](docs/OPERATIONS_RUNBOOK.md), and [maintenance](docs/MAINTENANCE.md). Worker rollback restores code, not rows, secrets, DNS, or schedules.

## Contribute and learn more

Read [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), and the [documentation index](docs/README.md). Keep changes focused and commit messages professional. Never publish credentials or private reports in issues.

Shipyard source uses the [MIT License](LICENSE). Third-party components retain their licenses, including [Reown Community License](public/licenses/reown-community-license.txt).

- [GenLayer documentation](https://docs.genlayer.com)
- [JavaScript SDK](https://docs.genlayer.com/api-references/genlayer-js)
- [GenLayer Studio](https://studio.genlayer.com)
- [Shipyard Journal](https://genshipyard.com/blog)
