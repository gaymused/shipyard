# Shipyard Product Implementation Plan

Status: Phases 1, 3, and 4 implemented with release qualification tracked separately.
Phase 2 foundation and Phase 5 implementation exit criteria are accepted. Phase 6
records scope is accepted. Phase 7 is closed by owner acceptance: warnings no
longer appear during wallet connection. Physical mobile-wallet verification moves
to production acceptance in Phase 10. Phase 8 has a qualified Studio-net
implementation checkpoint; live cross-environment acceptance remains explicit.
Phase 9 now includes a newly registered browser-reviewed test-signer journey with
independent accepted-finalization verification. Phases 8 through 10 have an
[implementation closeout](PHASES_8_9_10_CLOSEOUT.md); original launch requirements
are retained there. The owner requires corrections before release. Publication
was withdrawn and is on hold pending explicit approval. No phase status grants
deployment authorization.
See [the current implementation and acceptance record](PHASES_8_9_10.md).

Date: 9 December 2026. Progress updated 12 December 2026.

The user selected Phases 1, 3, and 4 for implementation. See the
[implementation record](PHASES_1_3_4.md), [work-item backlog](IMPLEMENTATION_BACKLOG.md),
and [dependency review](DEPENDENCY_REVIEW.md) for delivered behavior, evidence, and
remaining acceptance requirements. See the
[design foundation record](PHASE_2_DESIGN_FOUNDATION.md) for the approved reference,
selected first workflow, implemented shell and primitives, and acceptance limits.
The Phase 7 route migration is implemented. Current acceptance evidence is in
[Phases 5, 6, and 7](PHASES_5_6_7.md) and
[Phase 5 acceptance](PHASE_5_ACCEPTANCE.md). Historical wallet warning reports and
the deferred production mobile checks remain documented in the release record.

## Product objective

Position Shipyard as a complete application for discovering, using, publishing, and operating GenLayer applications. Contract development remains a supported workflow within the product. The primary experience must also serve people who want to use an application without editing Python.

The release combines protocol compatibility, trustworthy application records, a complete interface replacement, professional documentation, and reliable operations. A visual redesign cannot substitute for transaction correctness. Technical repairs must support the replacement interface rather than deepen dependencies on the current design.

The ten phases below define deliverables and exit criteria. They do not assign delivery dates, staffing, commercial demand, or unsupported network capabilities. Recheck upstream releases and endpoint capabilities during implementation. Record unresolved decisions before building dependent behavior.

## Standards applying to every phase

### Interface and design

- Replace the previous visual system using the owner's supplied HTML reference. The subsequent instruction to preserve all of that reference supersedes earlier blanket restrictions on its Field Console, blur, animation, typography, and red accent.
- Use the reference's monochrome editorial composition, clear hierarchy, restrained borders, deliberate spacing, and documented semantic tokens. Preserve its display and console typography while making ordinary application forms readable.
- Support light, dark, and system appearance. Persist an explicit preference and avoid theme flashes or hydration mismatches.
- Use semantic design tokens for every surface, border, text, focus, and state. Limit status color to an accessible functional purpose; pair it with text or an icon. Avoid a bright decorative accent palette.
- Establish responsive layouts, keyboard navigation, visible focus, accessible dialogs, understandable forms, and reduced-motion behavior. Target WCAG 2.2 AA and verify relevant criteria.
- Cover loading, empty, unavailable, permission, failure, pending, and recovery states in both themes.
- Treat the marketing site, authenticated application, administration, wallet handoff, metadata images, and documentation surfaces as one product family.
- Build new capabilities through shared domain services and new design-system components. The approved Field Console is a visual interaction, not an application transaction log.

### Writing and punctuation

- Remove em dashes from all Shipyard-authored code, comments, templates, UI copy, documentation, archived repository documents, public assets, and agent instructions. Include manually maintained ignored planning documents in the inventory.
- Detect literal characters and rendered equivalents, including escaped Unicode, HTML entities, and CSS-generated content. Regenerate build output from corrected sources.
- Rewrite sentences naturally with periods, commas, colons, or parentheses. Do not perform a blind character replacement that damages code, examples, or meaning.
- Exclude dependency directories, generated caches, and Git internals from source editing. Preserve externally supplied contract bytes, on-chain source, and user content used for verification. These are evidence or user data, not Shipyard editorial copy.
- Add an automated check that prevents em dashes from returning in owned source and rendered product copy. Keep detection patterns expressed as code points or escaped forms.
- Use precise, factual product language. Remove unsupported claims about speed, cost, security, decentralization, availability, compatibility, or financial settlement.
- Write new commit subjects as concise imperative Conventional Commits. Explain meaningful motivation, migration requirements, and risks in commit bodies. PR descriptions must explain resulting behavior and verification.
- Preserve published Git history. Professionalize new commits and review unpublished commit messages before publication. Rewriting published history is a separate operation requiring an explicit decision.
- Update documentation with the behavior it describes in the same change. Complete a final editorial review before launch.

### Engineering and release quality

- Separate protocol clients, argument encoding, transaction orchestration, persistence, and view components.
- Replace SDK `any` shims with supported types and validated application models.
- Use typed request schemas, bounded inputs, explicit timeouts, and actionable errors at external boundaries.
- Keep analytics separate from authoritative transactions, ownership, and reputation.
- Treat an unknown network or transaction outcome as unknown. Never infer compatibility or successful execution from a timeout.
- Protect existing history and public links during migrations. Use expand, backfill, validate, and contract steps where data changes require them.
- Give each implementation issue an owner when assigned, dependencies, acceptance criteria, verification, and rollback considerations. Keep each PR coherent and reviewable.
- Use feature flags for incomplete workflows. A hidden preview is not a supported public capability.

## Phase 1 Establish the baseline and repository standards

**Outcome:** A reproducible engineering baseline, an actionable audit backlog, and an enforceable professional writing standard.

**Work:**

1. Convert every audit finding into a tracked implementation item. Classify confirmed defects, upstream compatibility changes, product work, and decisions requiring evidence.
2. Inventory application routes, APIs, database tables, public content, agent resources, existing data formats, and operational scripts. Mark schema-only features as unimplemented.
3. Align the Node runtime, CI, package engines, and type packages with the actual supported dependency requirements. Resolve generated Next route-type checking failures reproducibly.
4. Triage the dependency audit by affected version, dependency path, deployment exposure, and available remediation. Resolve critical findings and define treatment and expiry for remaining accepted findings. Do not run an unreviewed forced dependency upgrade.
5. Make Cloudflare the clearly documented production deployment path if it remains the selected host. Apply clean-tree and traceable-commit checks to that path. Document the authoritative scheduler and the separate code, configuration, and data rollback procedures.
6. Perform the initial em-dash inventory and reviewed cleanup. Add source checks and PR guidance. Establish commit, changelog, naming, error-copy, and documentation conventions.
7. Correct immediately misleading README and product claims. Link historical documents to their replacement instead of leaving contradictory operating instructions.
8. Reconcile the historical secret-rotation action item without printing secret values. Record verified completion or a concrete remaining action.
9. Capture the baseline for accessibility, route loading, transaction completion, generation quality, and operational errors where measurement is available. Label missing measurements rather than inventing them.

**Primary areas:** `package.json`, lockfile, CI, deployment scripts, `CONTRIBUTING.md`, PR template, README, operational documents, public copy.

**Exit criteria:**

- A clean installation runs the documented lint, tests, type checking, and production build checks.
- Dependency findings have recorded remediation or a bounded exception with an owner.
- The production command and scheduler are unambiguous and guarded.
- Owned source passes the em-dash check, with generated and externally supplied content handled explicitly.
- Every audit finding has an implementation destination or a documented disposition.

## Phase 2 Define the product experience and build the design foundation

**Outcome:** A complete product structure and an implemented design system for the replacement interface.

**Depends on:** Phase 1 repository standards.

**Work:**

1. Define the principal journeys for application users, application publishers, builders, and maintainers. Use available evidence and user research to select the first complete application workflow.
2. Establish the information architecture for discovery, application details, projects, activity, transactions, settings, and advanced development. Keep developer concepts out of ordinary use flows when they do not help a decision.
3. Specify a project model that distinguishes an application, a source release, an environment deployment, and a transaction. Avoid using contract names as project identity.
4. Produce responsive layouts for the complete product, including public pages, administration, and wallet handoff. Define page hierarchy and navigation before individual feature screens.
5. Implement typography, spacing, layout, reference-derived surfaces, tables, buttons, fields, dialogs, menus, badges, notifications, and status timelines as shared primitives.
6. Implement light, dark, and system appearance with persisted preferences, server-compatible initialization, and semantic tokens. Audit contrast and focus in both themes.
7. Create a component reference containing every interaction state. Replace decorative terminal logs with a readable activity timeline; retain detailed diagnostics behind an appropriate view.
8. Establish visual regression fixtures and an accessibility checklist for the shared components. Decide the design direction using concrete screens before migrating all routes.

**Exit criteria:**

- The new shell and component reference work in both themes and at supported viewport sizes.
- Representative discovery, application, transaction, and project screens demonstrate the same design language.
- No new feature depends on the existing glass or terminal styling.
- The first application workflow and its user-visible completion criteria are explicitly selected.

## Phase 3 Modernize GenLayer compatibility and network identity

**Outcome:** A typed, capability-aware integration layer that can identify the intended deployment correctly.

**Depends on:** Phase 1. Network settings and status surfaces use Phase 2 primitives.

**Work:**

1. Recheck current GenLayer JS, consensus, Studio, executor, runner, and CLI compatibility. Pin and test a coherent release set. Verify Transaction Kit compatibility before selecting it as an implementation dependency.
2. Replace client type shims with supported SDK types. Isolate any temporary legacy adapter and document its retirement condition.
3. Introduce one environment registry for wallet chain data, Intelligent Contract RPC, explorer links, deployment identity, capabilities, lifecycle status, and compatibility metadata.
4. Model wallet chain identity separately from consensus deployment identity. Verify genesis and AddressManager or the supported equivalent before writes where applicable.
5. Keep Studionet, Localnet, and current Bradbury support according to verified capabilities. Add Studio-dev as a separate preview with reset expectations.
6. Implement Clarke's explicit SDK preset and deployment identity. Enable complete public workflows only after the required node RPC and capabilities are verified. Do not infer that an L2 RPC provides Intelligent Contract reads.
7. Remove Asimov from the default new-deployment flow while preserving historical records and links. Any continued write access requires current compatibility evidence.
8. Keep the GenLayer Chain L2 role explicit. Do not add `studio-next` as an independent network or invent a mainnet configuration.
9. Replace one-time block-number pings with bounded identity and capability checks, freshness, retry policy, and visible unavailable states. Distinguish endpoint reachability from deployment readiness.
10. Move runner hashes into versioned compatibility manifests. Support single-file, multi-file, and custom-profile capabilities only when tested. A custom profile must include validated deployment data, not just a replacement URL.
11. Remove duplicated network arrays from APIs, tabs, faucets, metadata, and agent resources. Count supported, preview, unavailable, and retired environments accurately.

**Exit criteria:**

- Every enabled environment has recorded identity and capability verification.
- Same-chain deployments cannot be confused by a chain-ID-only check.
- Unsupported or unknown capabilities block dependent writes with a clear explanation.
- Historical Asimov links remain readable or explain their availability accurately.

## Phase 4 Replace transaction handling with a reliable lifecycle

**Outcome:** Deployments and writes show correct costs, execution outcomes, and recovery options.

**Depends on:** Phase 3 integration layer and Phase 2 transaction components.

**Work:**

1. Implement one transaction service shared by deployment, interaction, comparison, test deployment, and wallet handoff.
2. Integrate supported fee estimation and measured fee profiles. Remove the unsupported source-size gas formula. Profile representative expensive and message-emitting branches.
3. Present transferred GEN, protocol deposit, price caps, appeal posture, consumed fees, and refunds as distinct values. Re-estimate invalid quotes before signing.
4. Detect fee behavior from capabilities and estimates. Replace hardcoded gasless assumptions and the free, instant test-deployment claim.
5. Persist the transaction identity immediately after submission. Support reopening, refresh, navigation, and tracking from another signed-in session where available.
6. Model awaiting signature, submitted, queued, executing, decided, finalized, failed, cancelled, and unresolved outcomes using the supported lifecycle. Preserve additional protocol detail without inventing progress.
7. Require both a successful protocol state and successful execution before marking an application action complete. Preserve a submitted hash when confirmation is interrupted.
8. Add supported top-up, cancellation, and appeal actions only when the current lifecycle permits them. Obtain authoritative quotes for recovery actions.
9. Normalize receipt and deployment-address decoding. Validate transaction identifiers and distinguish settlement transaction hashes from GenLayer transaction IDs where needed.
10. Make comparison use the same argument encoding and transaction service. Coordinate signing to avoid competing wallet network changes. Compare meaningful outcomes, fees, timing, and compatibility.
11. Replace optimistic faucet success with opened, requested, and funded states based on verifiable information. Use currently supported faucet flows and refresh balances.

**Exit criteria:**

- A failed or unresolved execution never appears successful.
- Refreshing after submission resumes tracking instead of encouraging duplicate submission.
- Fee-funded deployments and writes pass integration checks on supported environments.
- The review and outcome experience works in both themes, on mobile, and with keyboard navigation.

## Phase 5 Modernize contract authoring and certify the template library

**Outcome:** Current contracts receive accurate forms, validation, generation, and tested examples.

**Depends on:** Phases 3 and 4. Authoring interfaces use Phase 2 components.

**Work:**

1. Support current imports, contract declarations, runner formats, and runtime APIs. Preserve a clearly identified legacy path only where supported.
2. Use official schema generation and deployed-contract introspection where available. Restrict local parsing to clearly described offline assistance rather than a deployability guarantee.
3. Create a shared encoder for ordered constructor, read, and write arguments. Handle sized integers, bigint, booleans, addresses, collections, defaults, optional values, and supported complex types without silent substitution.
4. Fix helper-class constructor selection, quoted defaults, editor resets, missing required-value checks, and bigint result rendering. Preserve entered arguments across unrelated edits when their schema remains valid.
5. Update the generation prompt from versioned runtime references. Generate source and meaningful tests, return explicit validation status, and bound upstream requests and repair attempts.
6. Measure the configured model's output quality and availability. Add alternatives only after testing them. Add spend limits and appropriate authenticated quotas before expanding usage.
7. Execute all 20 templates against the selected runtime matrix. Add deterministic logic, mocked web/LLM, disagreement, malformed-response, access-control, and relevant fee-profile tests.
8. Correct financial demonstrations. Either implement and test actual value handling or rename and explain their bookkeeping scope. Fix escrow authorization and decision handling, crowdfunding deadline claims, and sports-bet lifecycle limits.
9. Correct Digital Pet's unreachable happy state and inaccurate neglect behavior. Bound story, persona, knowledge, and debate state and prompt growth. Define governance permissions for Living Constitution and related examples.
10. Replace strict comparison of generated prose with independent, source-grounded decision validation where appropriate. Test web failures, ambiguous inputs, prompt injection, and consensus disagreement.
11. Add supported packaging for multi-file and large contracts as an advanced workflow after compatibility and size constraints are established.

**Exit criteria:**

- Current official contract syntax passes the supported authoring workflow.
- Sports Bet Resolver presents its actual zero-argument constructor.
- No malformed input silently becomes a different value.
- Each published template has a version, tested runtime, behavior description, and certification result.
- Invalid generated output is never presented as validated or deployment-ready.

## Phase 6 Establish trustworthy records and secure application boundaries

**Outcome:** Registry entries, ownership, history, and reputation reflect confirmed evidence.

**Depends on:** Phases 3 through 5.

**Work:**

1. Introduce durable records for applications, releases, deployments, transactions, and provenance. Use deployment identity and canonical address consistently. Include reset identity for temporary environments.
2. Migrate address-only caches, history deduplication, attribution lookups, activity matching, and builder calculations. Preserve records that share an address across environments.
3. Store unproven registry submissions as pending. Retry and reconcile them; publish only after required evidence is established. Enrich incomplete rows instead of permanently ignoring duplicates.
4. Verify source with exact deployed bytes or a documented canonical code identity. Do not normalize meaningful Python string contents. Require valid deployment and execution evidence for attribution.
5. Separate source matching, proven deployer, compatibility testing, and independent review into precise trust indicators.
6. Make attribution and reputation updates atomic and idempotent. Unify leaderboard and profile calculations, invalidate relevant caches, and expose bounded-scan limitations where they remain.
7. Derive durable history from confirmed transaction records. Backfill transaction IDs, source references, constructor arguments where retained, and actual timestamps. Implement history import/export with validation and clear provenance.
8. Separate anonymous analytics from authenticated product events. Reject client events as proof of ownership or rewards. Add event schemas, metadata redaction, retention rules, and salt-rotation handling.
9. Complete SIWE field and time validation, contract-wallet verification where supported, durable nonce consumption, rate limits, and privileged-session protections. Add server-only import boundaries.
10. Use atomic rate-limit expiry and nonce operations. Define production behavior for failed Redis dependencies on sensitive and cost-bearing routes.
11. Validate addresses, hashes, own-property network membership, body sizes, decompressed source sizes, and upstream response sizes. Bound source diff work and return safe, actionable errors.
12. Add migration, authorization, concurrency, spoofed-event, cross-environment, and reconciliation tests. Verify RLS and service-role boundaries against the deployed access model.

**Exit criteria:**

- Fabricated analytics cannot create proven deployments, ownership, or reputation.
- Concurrent verification cannot duplicate attribution credit or lose increments.
- Source verification cannot approve semantically changed source through whitespace normalization.
- Existing history is preserved, reconciled, and identifiable by deployment.

## Phase 7 Replace the complete public and application interface

**Outcome:** Shipyard presents one coherent, accessible product with complete light and dark modes.

**Depends on:** Phase 2 foundation and the services delivered in Phases 3 through 6.

**Work:**

1. Replace the landing page with a clear description of supported application use, publishing, and operations. Show real product screens and substantiated capabilities.
2. Replace navigation and the application shell. Make discovery, projects, and recent activity accessible without making source code the mandatory entry point.
3. Rebuild registry, templates, builders, history, comparison, deployment, interaction, settings, admin, and wallet handoff with shared components. Preserve useful URLs through redirects or compatibility routes.
4. Add application details with purpose, publisher, deployment identity, verified facts, examples, required permissions, costs, and maintenance status.
5. Add schema-driven and publisher-configured action forms with clear labels, explanations, validation, review, and outcome states. Provide advanced contract methods separately.
6. Add discovery search, sorting, filters, pagination, and honest coverage information. Protect network switching and loading from stale-response races.
7. Make project and transaction views readable without terminal conventions. Offer detailed technical information on demand with copying and relevant explorer links.
8. Replace superseded styling with the approved reference and shared components. Preserve the explicitly approved Field Console, blur, animation, typography, and signal accent. Apply reduced-motion behavior and accessible contrast; retain the reference's checker identity consistently.
9. Rewrite all interface text, notifications, metadata, social images, manifests, feeds, robots/discovery files, and public agent descriptions to match actual behavior.
10. Test every route in both themes, system mode, narrow viewports, keyboard-only use, reduced motion, and failure states. Measure wallet-provider and editor loading costs and load them only where justified.

**Exit criteria:**

- Every shipped route uses the new design system, including admin and handoff.
- All owned product surfaces follow the approved reference and shared design system, including its explicitly preserved visual effects.
- Both themes cover normal, empty, pending, error, and disabled states without flashes or contrast failures.
- A user can discover an application and complete its supported action without editing Python.
- Owned rendered copy passes punctuation and terminology checks.

## Phase 8 Deliver application publishing and ongoing operations

**Outcome:** Publishers can release applications and maintain them after the initial deployment.

**Depends on:** Phases 4, 6, and 7.

**Work:**

1. Implement projects, workspaces, membership, and roles with tested authorization. Activate existing schema concepts through deliberate migrations rather than assuming they are production-ready.
2. Add a publishing workflow for a named application, description, action configuration, verified deployments, supported environments, examples, documentation, and release notes.
3. Implement immutable releases, deployment manifests, source hashes, runner/SDK compatibility, contract versions, collections, and provenance links. Separate application releases from mutable display metadata.
4. Support reviewed environment promotion and migration reports. Explain when a contract requires redeployment or a supported upgrade mechanism. Do not promise arbitrary state rollback on a blockchain.
5. Add an operations dashboard for transaction queues, failures, pending outcomes, fee consumption/refunds, availability, and compatibility drift.
6. Add saved applications, watchlists, and bounded alerts. Implement reliable notification delivery and unsubscribe controls. Authenticate webhook consumers, sign payloads, and retry with idempotency.
7. Create decision receipts containing available inputs, source references, result, execution, finality, fees, and supported recovery actions. Identify evidence the application did not record; do not invent validator reasoning.
8. Add operational audit history for privileged changes, membership, publishing, and deployment actions. Apply retention and export rules deliberately.
9. Test one complete publisher workflow from project creation through release, use, monitoring, incident handling, and subsequent release.

**Exit criteria:**

- A publisher can maintain a released application without relying on browser storage or manual explorer searches.
- Roles and private project boundaries pass authorization tests.
- Every release links to reproducible source and deployment information.
- Alerts and receipts reflect confirmed lifecycle evidence.

## Phase 9 Expand discovery and agent access and validate commercial value

**Outcome:** Shipyard supports repeat application use, verifiable agent interaction, and evidence-based commercial decisions.

**Depends on:** Phases 6 through 8.

**Work:**

1. Reassess ecosystem indexing against current node, event, and SDK capabilities. Implement durable cursors, bounded backfill, deduplication, retries, and cancellation/appeal handling where supported. Publish coverage and lag instead of implying complete enumeration.
2. Improve application and publisher discovery with maintained status, useful categories, verified compatibility, source provenance, and genuine usage signals. Define moderation, reporting, and spam handling.
3. Release the first selected end-user application workflow with its complete task experience, receipts, history, and return-use path. Expand to further use cases only after observing actual usage.
4. Harden agent handoff with registered short-lived requests, cryptographically strong state, strict versioned envelopes, atomic consumption, limits, and independent outcome verification. Support payable value and fee review consistently.
5. Move large or sensitive request payloads out of query strings. Preserve the reviewed browser signing boundary and document loopback, relay, and manual recovery behavior.
6. Publish versioned machine-readable capability, application, template, and interaction schemas. Add a narrowly scoped SDK or MCP interface only when its consumer workflow and authentication model are established.
7. Integrate Developer NFT and reward visibility only on deployments that actually support it. Distinguish testnet data and supported claims from revenue promises.
8. Validate which recurring capabilities users would pay for. If supported by evidence, implement explicit plans, quotas, entitlements, billing, signed billing webhooks, and cancellation. Do not charge for unavailable capabilities.
9. Update privacy, terms, retention, notification, and billing disclosures before enabling the related features.
10. Reassess the Clarke Quest draft separately. Naming services, sponsorship, dates, and reward assumptions must be verified. Any campaign completion uses confirmed actions and appropriate abuse controls.

**Exit criteria:**

- Discovery states its coverage and cannot turn fabricated events into trusted usage or reputation.
- An agent request can be reviewed, signed, recovered, and independently verified without access to private keys.
- One complete user-facing application has demonstrated task completion and measured return use.
- Any paid offering has working entitlements, billing recovery, and accurate terms.

## Phase 10 Complete quality assurance and launch the product

**Outcome:** A documented, supportable release with verified migration, interface quality, and operational ownership.

**Depends on:** All required release scope from Phases 1 through 9. Unvalidated commercial or campaign work remains disabled.

**Work:**

1. Run release qualification across supported environments and runtime versions, including wallet connection, contract-wallet behavior where supported, generation, deployment, reads, writes, verification, publishing, notifications, recovery, and agent handoff.
2. Test rejected signatures, fee changes, insufficient balances, RPC outages, temporary environment resets, queue delays, failed execution, appeals, expired sessions, database failures, and Redis failures.
3. Perform accessibility, desktop/mobile, browser, light/dark/system, visual regression, and content reviews across all shipped routes.
4. Measure public-page loading, application interaction, editor loading, and transaction-observation overhead. Set release performance budgets from measured results. Resolve unnecessary bundle weight and investigate build/source-map warnings.
5. Rehearse data migration, backfill, reconciliation, backup restoration, application rollback, and scheduler recovery. Preserve public links and label retired deployments.
6. Define and verify monitoring, error alerts, indexer lag, scheduler failures, transaction reconciliation, database growth, provider spending, and service availability. Assign operational ownership when the release team is established.
7. Rewrite the README, onboarding, architecture, deployment, migration, API, agent, troubleshooting, security, and contribution documents. Publish supported capabilities and known limitations in plain language.
8. Review the release's commit subjects, PR descriptions, changelog, legal copy, metadata, support links, and public examples. Re-run source and rendered-copy em-dash checks.
9. Document the maintenance cadence for SDKs, runners, network identity, templates, dependencies, compatibility dates, documentation links, and security advisories. Add automated drift alerts where they provide actionable evidence.
10. Release through staging and a bounded production rollout. Monitor real task completion, transaction outcomes, publishing success, repeat use, and support needs. Complete the observation record and remove superseded code after acceptance.

**Exit criteria:**

- Required automated and manual release checks pass, with unresolved limitations explicitly published.
- Migration and rollback rehearsals produce usable recovery evidence.
- Production has one authoritative scheduler, active monitoring, support guidance, and a completed observation report.
- Public documentation describes the shipped product accurately.
- The complete app meets the new visual and writing standards in both themes.

## Scope coverage

| Audit or product requirement | Owning phases |
| --- | --- |
| Professional writing, commits, README, documentation, and em-dash removal | 1 and 10, enforced throughout |
| Full visual replacement and light/dark/system appearance | 2 and 7, required throughout |
| Dependency vulnerabilities, Node support, generated types, and CI | 1 and 10 |
| SDK, consensus, executor, runner, and network compatibility | 3 |
| Clarke and Studio-dev, Bradbury verification, Asimov retirement, Localnet | 3 |
| Fees, lifecycle, execution success, recovery, comparison, and faucets | 4 |
| Schema parsing, typed arguments, AI generation, and all 20 templates | 5 |
| Source proof, registry admission, identity, history, reputation, and caches | 6 |
| SIWE, rate limits, payload boundaries, privacy, and service-role access | 1 and 6, verified in 10 |
| Discovery, application forms, public content, admin, and handoff UI | 7 |
| Workspaces, releases, versions, collections, publishing, and operations | 8 |
| Decision receipts, notifications, webhooks, audit history, and monitoring | 8 and 10 |
| Ecosystem indexing, agent interfaces, creator rewards, and commercial validation | 9 |
| Campaign and naming assumptions | 9, gated by verified dependencies |
| Accessibility, performance, migration, rollout, support, and maintenance | 2, 7, and 10 |

## Execution rules

Start with Phase 1. Phase 2 must establish the design system before new user-facing feature work expands. Phases 3 through 6 establish shared services that Phase 7 consumes. Small new-design previews may be built as those services become available; they must not create a second transaction or data implementation.

Phases 8 and 9 add recurring product value after the underlying records and user flows are dependable. Phase 10 qualifies the complete release. Acceptance requires evidence, not merely added screens or files. The implementation closeout separates completed engineering from retained launch requirements while publication is on hold; it does not mark unverified acceptance as passed.

At each phase boundary, record delivered behavior, verification results, remaining risks, migration status, and the next phase's resolved dependencies. Keep this document current as supported upstream behavior and product evidence change.
