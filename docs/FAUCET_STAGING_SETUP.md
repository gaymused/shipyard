# Faucet staging: two-service configuration

Updated 2026-12-21. Manual dashboard configuration is supported. A Cloudflare management API token is optional and is not required to render the widget or validate tokens using Siteverify.

## 1. Cloudflare Turnstile

Open https://dash.cloudflare.com/ in the authorized Judith account, select Turnstile and add a separate widget:

| Setting | Exact value |
| --- | --- |
| Widget name | Shipyard Faucet Staging |
| Hostname | `shipyard-staging.judithorluchee.workers.dev` |
| Widget mode | Managed |
| Pre-clearance | Disabled; this integration does not use clearance cookies |
| Browser action | `faucet-claim`, supplied by the existing widget integration |
| Public site-key binding | `NEXT_PUBLIC_FAUCET_TURNSTILE_SITE_KEY` |
| Server-only secret binding | `FAUCET_TURNSTILE_SECRET` |
| Server expected hostname | `FAUCET_TURNSTILE_HOSTNAME=shipyard-staging.judithorluchee.workers.dev` |

Use the unique real site key and secret issued for this widget. No expected literal site key exists before creation; do not use a dummy key as operational qualification. Hostname entries have no scheme, path or port. Do not add production or wildcard hostnames to this staging widget. If this exact widget already exists, reuse it instead of creating a duplicate.

The site key is public and belongs in the exact candidate's frontend build configuration. The secret belongs only in the separate staging runtime's secret store. Save the values directly through the approved local protected store or Cloudflare staging bindings, never chat, source code or public environment variables for the secret. Changing an existing Worker secret can create a new deployed version; prepare local bindings first while deployment remains on hold.

Actual qualification requires a fresh real browser token, successful server Siteverify with the exact hostname/action and challenge time, then duplicate rejection through Shipyard's atomic token reservation. A dashboard widget or accepted dummy token alone does not pass this gate.

Official references: [dashboard setup](https://developers.cloudflare.com/turnstile/get-started/), [server validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/).

## 2. GitHub OAuth

Open https://github.com/settings/applications/new under the authorized owner account. Use a separate staging OAuth application:

| Setting | Exact value |
| --- | --- |
| Application name | Shipyard Faucet Staging |
| Homepage | `https://shipyard-staging.judithorluchee.workers.dev` |
| Authorization callback | `https://shipyard-staging.judithorluchee.workers.dev/api/faucet/auth/callback` |
| Device flow | Disabled; the application uses the browser authorization-code flow |
| Requested scopes | No repository or email scopes |
| Client-ID binding | `SHIPYARD_FAUCET_GITHUB_CLIENT_ID` |
| Server-only client-secret binding | `SHIPYARD_FAUCET_GITHUB_CLIENT_SECRET` |
| Server application origin | `SHIPYARD_FAUCET_ORIGIN=https://shipyard-staging.judithorluchee.workers.dev` |

The existing implementation uses state, a browser binding, S256 PKCE, bounded token/profile requests and stable GitHub numeric identity. This is Shipyard's OAuth application, not Supabase's GitHub provider. Do not reuse a production application's credentials. Do not request identity documents, telephone numbers or email scopes.

The staging session and identity/privacy keys have already been generated securely outside Git. Do not rotate or replace those keys to complete this checklist; identity-key changes can invalidate retained cooldown bindings. Existing SIWE wallet authentication remains separately mandatory. A verified GitHub identity alone does not authorize a claim.

Official reference: [create an OAuth application](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app).

## Activation boundary

Manually entered secure bindings are accepted in the same environment variable names as API-created widgets. Shipyard never needs a management API token at request time. Do not expose configuration-check endpoints or secret values to prove this.

Keep public payouts disabled. Each eligible stable GitHub account and receiving wallet is entitled to one complete 50 GEN payout per rolling 168 hours. The configurable system-wide daily amount remains 50 GEN; daily count 50 and weekly amount 350 GEN are separate limits. The treasury floor is 10 GEN retained reserve plus a complete 50 GEN payout, its verified maximum fee and every outstanding reservation's principal and fee. No automatic refill or extra distribution is authorized.

Configuration completion does not establish hosted authentication, isolated signer authority, canonical reader trust, durable recovery, treasury sufficiency or release approval. Synthetic records and local simulations must be labeled separately from successful provider authentication or a real finalized payout. The earlier controlled 0.001 GEN payout is historical evidence for its original criterion and is not evidence of a qualified public 50 GEN claim.
