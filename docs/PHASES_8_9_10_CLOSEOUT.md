# Phases 8 through 10: implementation closeout

Updated 12 December 2026. The owner directed closing these implementation phases
before starting the next corrections and adjustments. This closes the current
engineering workstream. It does not certify all original acceptance criteria as
passed, authorize publication, or remove the outstanding requirements below.

The application changes remain in `gaymused/shipyard` and the local preview.
Production was restored to its previous Worker version and original schedule
after premature publication. No deployment is authorized. Subsequent corrections
must be reviewed locally before a separately approved release.

## Delivered implementation

| Phase | Delivered behavior | Closeout |
| --- | --- | --- |
| 8: publishing and operations | Private workspaces and roles; named applications; configured publishing; immutable exact-source releases and manifests; reviewed promotion reports; saved deployments and collections; private alerts; signed webhook outbox with retry and deduplication; decision receipts; recovery guidance; operations, incident and audit history; snapshot exports | Implementation closed. Hosted publisher and role-boundary journeys, isolated database checks, owned-receiver delivery checks, and recorded layout checks passed. Live cross-environment promotion and production notification activation remain separate acceptance requirements. |
| 9: discovery and agent access | Bounded known-address indexing with durable cursors and explicit coverage; category and maintenance filters; observed-write usage; private reports and publisher replies; registered agent requests and independent write verification; payloads outside review URLs; versioned machine schemas; inspect/use/save-and-return workflow | Implementation closed. Transport, authorization, schema, indexing and a newly reviewed browser-signed agent journey with independent finalization verification passed. Real task/return use remains unmeasured. Unsupported rewards, commercial offerings and campaigns remain disabled. |
| 10: engineering qualification and release preparation | Automated regressions; dual builds and packaging; selected route, theme, accessibility and failure checks; loading budgets; isolated restore and local rollback rehearsal; scheduler failure detection; operational and maintenance documentation; professional copy and publication records | Pre-release engineering workstream closed. Final corrected-app acceptance and launch remain on hold. Earlier publication is withdrawn; historical checks do not grant release approval. |

Original requirements remain in the [implementation plan](SHIPYARD_IMPLEMENTATION_PLAN.md)
and [backlog](IMPLEMENTATION_BACKLOG.md). Detailed historical evidence remains in
[the phase record](PHASES_8_9_10.md) and [qualification record](RELEASE_QUALIFICATION.md).

## Verified engineering baseline

- The final origin-fix source checkpoint
  `32fdf5ed42f071149fecc7f987b8240f4a2d986f42ed4d4b17b657a9bcf34e9f`
  passed `npm run check`: copy and credential checks, lint, 391 automated tests
  and TypeScript validation. Seventy-five opt-in tests were skipped. Both the
  Next production build and Worker staging build passed, followed by packaging
  dry run, with unchanged engineering source throughout. No upload occurred.
- The actual rebuilt Worker passed ten local HTTP rendering and anonymous-denial
  checks using blank service credentials and no remote bindings. Its local
  process needed restarting after the build; the first connection failure is
  preserved separately from the successful checks after restart.
- The refreshed optimized local app passed 14 HTTP/session checks. Three focused
  checks also passed foreign-origin rejection, localhost registration with the
  correct review origin, and independent verification of the new signed journey.
  The browser-asset scan found none of eight configured server-secret values
  or their URL/JSON encodings across 470 files. It is not a universal detector.
- The frozen application checkpoint passed 387 automated tests, 34 offline
  contract behavior tests, lint, both builds, packaging, generated-source checks,
  and copy and credential scans. Seventy-five opt-in tests were skipped.
- Recorded browser checks passed 92 route and appearance cases, 28 deliberate
  failure cases, and ten initial JavaScript budgets. These selected checks do not
  certify every accessibility requirement or physical device.
- An isolated restoration matched all 35 public tables' row digests, RLS, and
  browser-role grants. Local previous/candidate/rollback/restore checks passed.
- Historical staging and withdrawn-production checks passed the recorded public
  reads, session establishment, isolation and replay rejection, and discovery
  layouts. The owner confirmed a Zerion read returned `Hello World` and its
  connection survived reload. This does not establish MetaMask Mobile acceptance.
- The owner-authorized production rollback restored the prior version at 100
  percent and removed the newly introduced minute schedule. Read-only page and
  asset checks passed. Database records and applied migrations were preserved.
- Two minute-schedule invocations succeeded before withdrawal. A daily-handler
  indexing failure was retained, bounded recovery succeeded, and the next manual
  full daily-handler check passed. The original cause is unestablished; sustained
  scheduler reliability and notification delivery are not inferred.
- The final agent journey used the local app and an isolated external test
  signer. It registered an exact-environment request, reviewed fees, submitted
  `set_value(42)` once on the existing Studio qualification counter, polled the
  result, and independently matched sender, target, calldata, transferred value,
  deposit bound, source and environment to accepted finalization. The reviewed
  deposit was `0.000295695000018429` test GEN, below the `0.02` test GEN ceiling;
  contract transfer was zero. Reload caused no second submission, and a repeated
  result poll returned 410. This is a controlled test signer, not physical
  MetaMask Mobile certification. No personal wallet or real funds were used.
- This journey exposed and corrected a local bind-address origin defect.
  Valid localhost and LAN requests now use their HTTP destination Host when
  Next's internal URL uses a wildcard bind address. Foreign origins remain
  rejected; Origin and forwarding headers cannot choose the trusted authority.
  The local sign-in, session read, consumed-nonce rejection and logout check passed.
- Local WebKit discovery passed four width/theme cases, including main-content
  axe checks. Firefox passed four functional width/theme cases without overflow
  or uncaught errors. Its separate axe attempts crashed the page process; Firefox
  accessibility scanning remains unqualified. Those failed attempts are retained.

## Requirements carried to release acceptance

These items remain open. They are transferred from the implementation workstream,
not deleted, passed, or silently waived. Corrections can proceed without releasing
the app or activating the dependent features.

| Requirement | Evidence or decision still needed | Handling during corrections |
| --- | --- | --- |
| Final application acceptance | Owner review of the corrected interface, content and workflows, followed by checks affected by those corrections | Keep changes local and in GitHub. Preserve existing public URLs and exact qualified source bytes. |
| Live environment promotion | A recorded supported destination, verified source and environment identities, and a reviewed migration/promotion journey | Keep unqualified public-node writes unavailable. Do not invent a node URL or deployment target. |
| Private report resolution | Selection of the staff identity, sign-in method, and authorized people | Resolution remains restricted. A wallet is not mandated by the product requirement. Public administration does not grant access to private report text. |
| Physical wallets and browser coverage | MetaMask Mobile on iPhone and any changed wallet flows; additional browser/accessibility evidence where incomplete | Preserve the reported Zerion result. Do not infer other wallets from it or from emulation. |
| Notifications | Verified production receiver, signing configuration, unsubscribe, retry and deduplication acceptance before enabling outbound delivery | Outbound delivery remains disabled without its documented configuration. |
| Operations and recovery | Actual daily scheduled completion, failure alert delivery, recipients and ownership, legacy scheduler absence, compatible code/configuration/data recovery and sustained observation | Keep the original production schedule restored. No new schedule or provider setting is authorized by this closeout. The completed rollback does not certify every recovery scenario. |
| Performance and compatibility | Transaction-observation overhead, field performance and remaining upstream warning/runtime review on the corrected candidate | Retain measured loading budgets and documented limitations. Do not claim field performance from local timings. |
| Real product use | Genuine task completion, publisher activity, support needs and measured return use | Neither the controlled signed journey nor other qualification fixtures are adoption. Collect evidence only from actual use. |
| Conditional rewards and commercial work | Supporting reward deployment; verified campaign terms; willingness-to-pay evidence; then applicable entitlements, billing recovery and disclosures | Unsupported rewards, billing and campaigns stay unavailable or disabled. No paid model evaluation or commercial activation is authorized. |
| Publication | Explicit owner approval of the final reviewed candidate and release plan | Follow [deployment policy](DEPLOYMENT_POLICY.md). Neither phase closure nor a GitHub push authorizes staging or production publication. |

## Next workstream

Proceed to the owner's corrections and adjustments against the local preview.
Use focused validation for changed behavior. Repeat the combined engineering
qualification when a corrected candidate is ready for review, rather than
rebuilding unchanged application code for documentation updates. Deployment stays
on hold until explicitly approved.

Current ignored evidence includes `phase-closeout-builds.json`,
`phase-closeout-check.log`, `phase-closeout-preview-smoke.json`,
`phase-closeout-optimized-handoff.json`, `phase-closeout-browser-secret-scan.json`,
`agent-signed-journey/report.json`, `siwe-live.json`,
`worker-runtime/report.json`, `local-webkit-discovery/report.json` and
`local-firefox-functional/report.json`
under `.qualification/`. Private capabilities and signing credentials are not
included in public evidence or committed to Git.
