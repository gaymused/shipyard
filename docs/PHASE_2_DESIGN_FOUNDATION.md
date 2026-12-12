# Phase 2: product experience and design foundation

Updated 9 December 2026. The foundation is implemented and locally qualified. This document distinguishes
working foundations from future screen migration and release acceptance.

## Approved direction

The owner supplied `Qwen_html_20261209_qhcy3lutg.html` and explicitly requested
preservation of all its visual features. That decision supersedes the earlier
blanket exclusion of the reference's fixed Field Console, blurred surfaces,
animation, editorial typography, and monochrome presentation with a red accent.
The reference SHA-256 is
`3966e9b248add613d714e2fa28475febd9c86e407843f5d28aede6b10eb6fd18`.

Shipyard uses the supplied composition with truthful product copy, working contract
entry, bundled graphics, self-hosted licensed fonts, and light/dark/system appearance.
The original research claims, benchmark figures, company claims, and simulated
waitlist are not product evidence and are not presented as Shipyard capabilities.
Field controls remain visual controls. They do not change contract execution.

### Typography follow-up, 10 December

The owner requested retirement of the old fonts across all surfaces. Explicit Inter
and Fira Code declarations were removed from global styles, transaction controls,
and legacy utility styling. Tailwind families now reference the shared tokens:
Space Grotesk for interface text, Instrument Serif for editorial display, and IBM
Plex Mono for code and technical labels. Standard platform fallbacks remain for
font-loading failures. The approved reference families were preserved.

Open Graph and Twitter images now bundle the licensed Space Grotesk WOFF1 font.
The generated font module avoids runtime filesystem access and external font
fetches in Next and Workers. Its bytes are checked against the owned asset in CI.
The font manifest records the pinned source, version, and license.

Rendered typography checks passed on twenty routes with loaded self-hosted
faces, approved computed families, no retired font requests, and no uncaught page
errors. Both social-image routes returned valid PNGs and were visually inspected.
Copy scanning now rejects reintroduced retired-font declarations in owned UI code.

The final font-data implementation passed the Next and Vinext production builds
and a Wrangler dry run without upload. The latter reported 164 client asset files,
8,619.01 KiB total upload, and 2,546.06 KiB gzip. Fresh metadata and application
requests returned HTTP 200 with no metadata error in the restarted preview log.

## First complete workflow

The owner delegated selection of the best first workflow. The selected priority is:
discover a contract, understand its supported actions, review the cost, use it, and
follow the outcome. This choice builds on existing registry, schema-based forms,
fee review, and transaction tracking. It does not assert market validation or
invent a particular end-user application category.

A successful journey must allow a person to:

1. Browse recorded contracts with honest coverage and environment information.
2. Open a contract and understand its purpose and available evidence. Missing
   publisher descriptions remain visibly missing until publishing is implemented.
3. Read supported data without a wallet where the environment permits it.
4. Enter validated action inputs, inspect transferred value and protocol deposit,
   then approve or decline a wallet request.
5. Distinguish submission, queueing, execution, decision, and final settlement.
6. Recover observation after refresh without resubmitting the action. A failed
   execution must not appear as success merely because the protocol finalized.

Publishers subsequently need projects, immutable releases, verified deployments,
action descriptions, and release maintenance. Builders retain source, templates,
deployment, and advanced method access. Maintainers need compatibility, operations,
moderation, and evidence of privileged changes. Those capabilities remain assigned
to their implementation phases rather than implied by navigation.

## Information architecture

| Destination | Purpose | Delivery |
| --- | --- | --- |
| Home | Explain the product and open discovery or a contract | New reference-based page |
| Discover | Find recorded contracts, later published applications | Existing registry; replacement in Phase 7 |
| Application / contract | Understand and use supported actions | Existing interaction route; replacement in Phase 7 |
| Transactions | Observe outcomes and resume pending actions | Existing history and shared lifecycle service |
| Advanced build | Templates, source, deployment, comparison, agent handoff | Existing capabilities, shared shell |
| Projects | Publish and maintain applications and releases | Phase 8; illustrative study only |
| Settings | Appearance, wallet/session, later notification preferences | Appearance and wallet controls now; route later |
| Administration | Privileged operations and moderation | Existing access boundary; redesign later |

Existing URLs remain usable. The new shell labels registry as Discover and history
as Transactions. Unimplemented product destinations are not advertised as working
features. Public editorial/legal pages and administration still require their
full route-specific redesign in Phase 7.

## Product records

| Record | Identity and relationship | Mutable information |
| --- | --- | --- |
| Application | Stable product identity belonging to a publisher or workspace | Purpose, display metadata, supported action presentation |
| Release | Immutable source hash, runner, SDK compatibility, schema, and manifest, linked to an application | Release notes can have a separately audited editorial revision |
| Deployment | Release plus verified consensus environment/deployment identity and contract address | Observed availability and maintenance status |
| Transaction | Submitted identity scoped to consensus deployment, sender, and action | Observations, final outcome, fee accounting, recovery hashes |

Contract names and wallet chain IDs are not sufficient product or deployment
identities. Source releases and display metadata must not be conflated. Phase 2
defines the model; it performs no database migration and creates no project or
release backend. The Phase 6/8 authorization and persistence design must implement
and test these boundaries.

## Implemented foundation

- Semantic colors, typography, spacing, surfaces, borders, and focus styles.
- Persisted light/dark/system preference with early initialization, system changes,
  cross-tab updates, and a shared appearance control.
- Shared application header, desktop navigation, mobile navigation, and skip link.
- Buttons, labeled fields, validation, badges, inline notices, skeletons, empty
  states, disclosures, native modal dialogs, keyboard tabs, tables, and timelines.
- `/design-system` contains interactive controls and explicitly illustrative
  discovery, application, transaction, and project studies. It submits no actions.
- Wallet handoff uses the real transaction review component with an explicitly
  illustrative quote and no signing provider. An administration study defines the
  shared layout and denied-access state without exposing private data.
- The landing page owns its React document. Its field engine cleans up listeners,
  timers, observers, animation frames, and graphics when unmounted.

The old route bodies are not yet converted to these primitives. A shared shell and
theme toggle alone do not establish complete light-theme coverage of those bodies.

## Verification and acceptance

Capture desktop and narrow viewport fixtures for both themes and system appearance.
Check overflow, menu Escape behavior, dialog focus containment and return, keyboard
tabs, form labels/errors, reduced motion, rendered punctuation, and page errors.
Review screenshots visually before calling them accepted. Repeat on the real
transaction review/status views, wallet connection, network failures, and an
unavailable environment. Contrast and assistive-technology review remain separate
from simple browser assertions; no WCAG certification is claimed.

The recorded foundation pass covers 12 viewport/appearance combinations, eight
explicit-theme automated accessibility scans, keyboard tabs and dialogs, the real
transaction review in a fixture context, and both graphics renderers. Full route
migration and release-level accessibility acceptance remain separate work.

## Repeating the browser checks

The browser check is `scripts/qualify-design.py`. It uses a local Chrome installation,
Python Playwright 1.65.3, and axe-core 4.14.1. These optional qualification tools are
isolated from the application dependency tree:

```powershell
python -m venv .qualification/venv
.qualification/venv/Scripts/python.exe -m pip install playwright==1.65.3
npm install --prefix .qualification/browser-tools --ignore-scripts --no-audit --no-fund axe-core@4.14.1
.qualification/venv/Scripts/python.exe scripts/qualify-design.py
.qualification/venv/Scripts/python.exe scripts/qualify-field.py
```

Start the preview first. `SHIPYARD_PREVIEW_URL` overrides the default
`http://localhost:3012`; `SHIPYARD_BROWSER_CHANNEL` overrides `chrome`. The check
captures 1440px and 390px views in light, dark, and system appearance. It verifies
form rejection, preference persistence, modal Escape and focus return, keyboard
tabs, transaction review cancellation without a wallet request, overflow, page
errors, and owned rendered punctuation. The two explicit themes receive automated
WCAG A/AA scans. Reports and screenshots remain in ignored `.qualification/design`.

Accessibility findings requiring human review are retained separately in the axe
report's `incomplete` entries. Passing the automated checks does not certify every
WCAG criterion or migrate the legacy route bodies.
