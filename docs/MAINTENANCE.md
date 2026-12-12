# Maintenance and compatibility review

Updated 12 December 2026. The cadence below is a release operating procedure;
it does not imply that scheduled checks or notification recipients are configured.

| Cadence | Review | Required action |
| --- | --- | --- |
| Every pull request | Locked dependencies, credential and copy scans, lint, tests, types, both builds, and Worker packaging | Investigate failures on the actual revision. Preserve failed evidence and re-run only checks affected by a correction. |
| Weekly | GenLayer SDK releases, runner documentation, network configuration, and provider notices | Compare with the pinned SDK and recorded runner identities. A newer version is a review trigger, not proof that an automatic upgrade is safe. |
| Weekly | Dependency security advisories and reachable production code | Review severity and affected paths. Qualify a lockfile change rather than suppressing a finding solely because a build succeeds. |
| Weekly | Scheduler completion, blocked index jobs, oldest pending records, delivery failures, database growth, and actual provider costs | Identify an owner and concrete response. Missing data remains unknown. Use the operations runbook. |
| Monthly and before release | Templates, method/constructor examples, supported environment identities, public documentation links, and qualification dates | Re-qualify changed exact source against the relevant runtime. Never carry old source observations onto a revised template. |
| Before changing a network | Official Intelligent Contract node evidence, chain and environment identity, wallet behavior, SDK support, fees, and reset handling | Qualify reads, writes, and recovery separately. An explorer or EVM endpoint alone does not establish Intelligent Contract support. Preserve historical records when retiring access. |

The release record must retain the SDK version, runner hash, qualification date,
source hash, and exact network environment where available. Consult
[runtime compatibility](GENLAYER_RUNTIME_COMPATIBILITY.md) and the recorded
template observations. Optional RPC methods and unsupported reward APIs must
remain visibly unavailable rather than becoming fabricated zero values.

The optional code editor currently loads Monaco 0.55.1 from the loader's pinned
CDN path; the installed Monaco dependency supplying editor types is 0.58.0. These are separate runtime
and build dependencies. The measured editor test passed editing and return to the
plain text field. Do not claim the browser runtime is 0.58.0 or upgrade it without
checking both application builds, editor loading, text preservation, themes,
keyboard use, and the unavailable-CDN fallback. The plain text editor remains
usable without loading Monaco.

Current Worker builds emit upstream RSC source-map warnings, large-chunk warnings,
and a browser-externalization warning for the SDK dependency's optional Tempo
worker code. Preserve the warnings and check actual Worker rendering and browser
behavior. Initial JavaScript budgets are measured separately. Do not raise a
budget or suppress warnings to represent an unmeasured improvement. Source-map
quality and optional-code reachability remain release review items.

Inspection of the installed optional Tempo worker module found a Node-runtime
guard and a lazy `node:worker_threads` import, with a separate browser worker
implementation. This explains the bundler warning; it does not certify every
consumer path as unreachable. Keep runtime checks and measured budgets alongside
the warning instead of suppressing it.

Preserve the exact bytes of qualified examples and applied SQL migrations.
`.gitattributes` disables line-ending conversion for those paths and keeps the
generated template bundle in LF format. Six qualified examples and the first
records migration currently contain CRLF bytes. Changing those bytes would change
their recorded hashes even if their language semantics stayed the same. Check a
clean checkout with `node scripts/build-template-sources.mjs --check` and compare
critical source/migration bytes with the candidate tree before publication.

CI runs for pull requests and pushes to `main`. It does not currently schedule
weekly upstream checks or open issues automatically. Any future drift job should
report the observed version or failed check, retain a dated artifact, and avoid
automatic dependency upgrades or funded transactions. Assign its recipient and
confirm delivery before calling it an operational alert.

Use professional, factual commit subjects describing the resulting behavior,
followed by relevant validation and limitations in the PR description. Do not
rewrite published history to change punctuation. Owned source and documentation
use ordinary punctuation without em dashes; `npm run check:copy` enforces this
for its documented scope. Review rendered pages as well as source files.
