# Production Deployment Policy

Updated: 12 December 2026

## Authority and environment selection

Deploying to production or staging requires the owner's explicit approval for
that publication. Instructions to implement phases, fix blockers, push to GitHub,
or run acceptance checks do not authorize deployment. Keep the local preview
available while corrections are reviewed. Do not configure automatic publication
from GitHub without explicit approval.

On 12 December, the owner authorized restoring the previous production version
after a premature publication. That rollback authorization does not authorize
publishing the ongoing implementation. The owner subsequently authorized the
design correction release with "resume deployment when everything checks".
This authorizes staging verification followed by production publication when
the release checks pass. It does not authorize automatic future deployments.
See the [withdrawal record](RELEASE_2026_12_12.md) for the earlier event.

The production destination is `https://genshipyard.com`, served by the configured
Cloudflare Worker `shipyard-production`. Staging uses `shipyard-staging`.
The historical Vercel deployment is not the normal publication path.
The account selected in `wrangler.jsonc` was verified by read-only inspection of
both existing Workers. Account selection must remain explicit in non-interactive
release commands.

`npm run deploy` runs the clean-tree and remote-commit guard before building.
The deployment wrapper sets `CLOUDFLARE_ENV=production` before Vite starts,
checks the generated Worker name, and deploys that artifact. `deploy:vinext`
uses the same guarded path. `npm run deploy:staging` builds the staging target.
Changing an environment only at deploy time does not retarget a flattened build.

Do not put secrets in command arguments, source files, public build variables,
or operational reports. Keep deployed secrets in the provider's secret store.
Public WalletConnect and RPC settings must be present when the client is built.

## Required validation

Run `npm ci`, `npm run check`, `npm run build`, and `npm run build:vinext`.
Use the installed Wrangler command to dry-run the generated Worker artifact.
Run the optional hosted RPC checks when changing SDKs or runner manifests.
Funded wallet deployment and recovery checks remain separate from read-only tests.

Review dependency findings in `docs/DEPENDENCY_REVIEW.md`. A successful build
does not establish that every advisory is unreachable in the deployed product.

## Scheduler

Cloudflare production Cron declares the daily rollup at `10 0 * * *` UTC.
Minute-based webhook dispatch remains unscheduled until outbound delivery is
configured and qualified. The Worker calls protected handlers in-process
using `CRON_SECRET`. Staging and the default root profile do not schedule jobs.
The Vercel source configuration declares no competing cron. `keep_vars` preserves
existing provider-managed variables; explicitly configured variables still take
precedence. Secret bindings remain in the provider's secret store.

The daily completion record must include successful secondary tasks. An HTTP 200
with unavailable reconciliation, retention, alert cleanup, or indexing is a failed
scheduled invocation. Provider alert recipients and remote execution history
require separate verification. See [the operations runbook](OPERATIONS_RUNBOOK.md).

Changing source configuration does not prove that an old remote scheduler has
stopped. Verify the deployed scheduler before release and record its execution.

## Rollout

1. Record the commit, artifact identity, generated Worker name, configured
   bindings, active version, and scheduler state without recording secrets.
2. Deploy staging and exercise the changed public and authenticated workflows.
3. Publish the reviewed production artifact through the guarded command.
4. Verify canonical host routing, session isolation, API access, network
   readiness, analytics scheduling, and relevant transaction workflows.
5. Monitor errors and complete an observation record. Preserve the previous
   known-good artifact and its matching configuration until acceptance.

## Recovery

Code rollback restores a recorded Worker version. It does not restore database
rows, secrets, bindings, domains, DNS, or Cron configuration. Verify those
separately and use the relevant provider's current documented commands.

Data recovery requires a verified backup and a migration-specific procedure.
Network or contract deployment changes require explicit compatibility and state
handling. Do not describe contract redeployment as arbitrary state rollback.

Disable a competing scheduler before restoring another one. DNS changes and
certificate recovery have their own propagation and verification requirements.
The historical Vercel deployment is not a validated fallback unless it has been
independently restored and tested.

## Historical records

`cloudflare-migration.md` and `cloudflare-stabilization.md` retain earlier
operational evidence. Their pending checkpoints and historical commands are not
current deployment authorization or proof of later production state.
