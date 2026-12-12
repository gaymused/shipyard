# Changelog

All notable changes to Shipyard will be documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and releases use [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- Updated product typography to Inter and technical text to Commit Mono while
  preserving the original hero heading fonts. Added grouped icon navigation,
  a collapsible desktop sidebar, and an accessible mobile navigation sheet.
- Replaced appearance selectors with icon controls, corrected landing dropdown
  contrast, removed scroll-linked hero text movement, and connected capability
  links to the corresponding application workflows.
- Refreshed the landing footer, application previews, and shared page styling.

### Added

- Live GenLayer testnet activity in the landing chart, using a verified window
  of consecutive blocks from the shared Clarke and Bradbury settlement chain.
  The chart includes freshness, failure states, and an accessible block table.
- Help and Status pages for onboarding, recovery guidance, environment checks,
  and registry coverage. These changes remain local pending release approval.

### Fixed

- Corrected local preview origin handling when Next binds to all interfaces.
  Workspace, saved-app, report, webhook and handoff requests now compare the
  browser origin against the actual destination Host in that case. Sign-in
  challenges and verification use the same origin. Foreign origins remain
  rejected, and forwarding headers cannot select the trusted authority.
- Qualified a newly registered browser-reviewed agent write with an isolated
  test signer, independent accepted-finalization verification, reload protection
  and single-use result delivery. No application publication is authorized.

## Withdrawn production publication: 12 December 2026

Application commit `784abb707481b724a9ebbdf269bb5932297b46e6` was published
prematurely. At the owner's direction, the previous production version and
schedule were restored. All implementation changes remain in the repository;
the work is unfinished and requires corrections before release approval.
See the [withdrawal record](docs/RELEASE_2026_12_12.md) for immutable identities
and verification. The changes below describe ongoing implementation.

### Changed

- Added private publisher workspaces, immutable source-bound releases, reviewed
  application actions, saved deployments, collections, and private alerts.
- Added decision receipts, bounded operations history and export, incident
  updates, and signed webhook delivery with retries and idempotency.
- Added resumable indexing of known deployment addresses with explicit coverage
  limits, category and maintenance filters, and observed successful-write counts.
- Added private community reports, publisher replies, and immutable report history.
  Moderator resolution requires a separately assigned identity.
- Added registered agent handoff with exact environment binding, bounded machine
  schemas, and independent verification of supported Studio write transactions.
- Added manual contract-NFT inspection that preserves unsupported results as
  unavailable. Billing and unqualified campaign features remain disabled.
- Made incomplete daily maintenance tasks fail the scheduled invocation, selected
  the verified Cloudflare account explicitly, and documented operations and recovery.
- Updated application metadata to describe discovery, use, publishing, and operations.
- Preserved exact qualified example and applied migration bytes across Git
  checkouts, with LF enforced for the generated template bundle.
- Retired Inter and Fira Code declarations across owned application styles.
  Shared typography now governs legacy utility classes and transaction controls;
  social images use the same self-hosted Space Grotesk family as the app.
- Made the operations dashboard, analytics, and bounded record-maintenance actions
  public at the owner's request. Retired password login and retained independent
  receipt admission, validation, and durable production rate limits.
- Added bounded concurrent reconciliation with per-batch outcome counts and
  isolation of failed observations. Added analytics hash-configuration epochs to
  identify discontinuities without changing the configured salt or historical hashes.
- Rebuilt the application around the approved reference design, shared navigation,
  responsive layouts, and light, dark, and system appearance settings.
- Added receipt-backed discovery, builder profiles, deployment history, manual
  write-observation synchronization, and reviewed transaction archive import.
- Applied additive evidence-record migrations with service-role access controls,
  immutable source versions, and chain-specific transaction identities.
- Updated all twenty example contracts for the pinned runtime, bounded inputs and
  state, explicit authority, and accurate financial demonstration descriptions.
- Added exact-source qualification records for schema checks, mock behavior, and
  finalized constructor executions without implying complete behavior certification.
- Added bounded authenticated AI generation, conservative spend reservation, and
  isolated generated-test evaluation. Production generation remains budget-gated.
- Reworked source editing and schema-based forms to preserve compatible inputs and
  support runtime-authoritative positional and keyword arguments.
- Restricted contract-wallet administration to explicit chain-and-address entries.
- Updated the GenLayer SDK, framework, Worker build stack, and Node baseline.
- Centralized environment identity and capability checks. Added Studio development
  preview and configured Clarke support; disabled new Asimov transactions.
- Replaced separate transaction paths with reviewed fees, durable browser records,
  execution-aware finality, and capability-gated recovery controls.
- Added strict schema-based arguments and environment-aware source cache migration.
- Corrected faucet behavior and unsupported cost, speed, and availability claims.
- Removed unsupported dash punctuation from owned source and added CI enforcement.
- Guarded Cloudflare production builds and documented dependency and release gates.
- Standardized repository contribution and commit conventions.
- Updated public documentation and package metadata to match the current
  Shipyard product.
