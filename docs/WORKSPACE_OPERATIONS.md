# Workspace operations and incident history

Workspace operations combine recorded transaction facts with publisher-maintained
incident reports. These have different authority. An incident marked resolved is
a publisher statement; it does not alter a transaction, prove successful execution,
change contract state, or roll back a blockchain.

## Publish a reviewed application

Save application information from the recorded deployment's application page.
The recorded deployer controls its action labels, explanations and input examples.
In the workspace, choose a source-matched deployment and review the displayed
configuration revision before publishing. Publication repeats current publisher
authorization and matches the environment, exact source and runtime schema.
An unavailable or changed runtime prevents publication.

Version 2 release manifests preserve that configuration, application identity and
runtime check time. Release links require workspace membership and load the pinned
revision. Later display edits cannot rewrite it. Current runtime permissions and
fee review remain authoritative. Historical manifests are unchanged and identify
their missing configuration explicitly.

`GET /api/workspaces/releases` requires `workspaceId` and exactly one of
`deploymentId` for publishing review or `releaseId` for the preserved experience.
`POST /api/workspaces/releases` accepts the existing release fields plus the
integer `presentationRevision` shown during review. The original
`POST /api/workspaces` release action uses this same boundary and requires that
field too. A changed revision returns 409; missing configuration returns 400.
Both routes require a wallet session, same-origin mutations and current roles.
Responses are private and uncached. No blockchain transaction is sent by publishing.

## Deployment audit boundaries

Workspace audit entries preserve membership, application, release, webhook and
incident changes. Each release publication names its exact deployment ID. Its
immutable manifest carries the confirmed deployment transaction, deployer/source
provenance and exact environment identity, so exported release history can be
reconciled with the recorded deployment evidence.

Deployment broadcasting occurs in the separate transaction workflow. A workspace
publication links that evidence; it does not broadcast another deployment. Earlier
deployment attempts are not retroactively represented as workspace member actions.
Server-confirmed deployment and transaction records preserve observed outcomes;
browser-only attempts that were never synchronized remain outside server coverage.
The audit deliberately makes that gap explicit instead of inventing actor history.

## Recorded overview

The overview summarizes up to one hundred recent server-recorded transactions
for deployments in the workspace's published releases. It shows observed phases
including submitted, queued, executing, decided, finalized, failed, cancelled,
and unresolved when present. These are bounded observations, not network totals.
Nonterminal observations can be stale until the submitting wallet refreshes them.
Recorded write observations offer a separate current recovery check for their
original submitting wallet. It reads current evidence and sends no recovery
request. See [receipt and recovery semantics](DECISION_RECEIPTS.md).

Fee totals use only the latest retained receipt snapshot with the same transaction
and exact environment identity and a matching observed phase. Exact integer
accounting is preserved. Missing or unsupported settlement stays unavailable.
Totals cover all contributors' protocol deposits, consumption, and refunds;
transferred value and wallet gas are excluded. They do not establish an individual
wallet's refund entitlement. The coverage count is shown alongside the totals.

## Current deployment checks

**Inspect current deployment** performs a manual, read-only check of a recent
release. It compares the configured environment identity before and after reading
the deployment's code and schema. An environment reset invalidates the inspection
instead of attaching observations from a replacement environment to an old release.

Source comparison uses the hash of exact returned code bytes. Runtime schema
comparison uses checked schema structure with stable object-key ordering. A
missing or unsupported response remains unavailable. A match establishes neither
behavioral correctness nor independent security review. The check does not submit
a transaction and does not provide continuous uptime monitoring.

The current selector covers the workspace's latest one hundred release records.
Each wallet can request at most six probes per minute, in addition to the general
workspace limits. Checks use the configured network clients and their deadlines.
They do not guess replacement node URLs or silently switch networks.

## Incident lifecycle

Owners and editors can report incidents and assign a current owner or editor.
Viewers can read reports and immutable updates. A report can concern the workspace,
an application, or a specific release. When linking a transaction, select its
released deployment; the server requires the transaction's recorded environment
and target address to match exactly.

Reports start as **investigating**. Publishers can record **identified**,
**monitoring**, and **resolved** updates. Reopening a resolved report starts with
investigating. Each update requires a message, severity, current publisher assignee,
and the revision the publisher reviewed. Competing updates admit one revision;
stale revisions return HTTP 409 and must reload before another edit.

Every incident creation and update writes a workspace audit entry and an immutable
incident-history record in the same transaction. Membership changes are checked
while holding the workspace lock. A removed editor cannot continue using an earlier
page or cursor to publish an update. Existing assignments remain as historical
references; a future update must choose a current publisher.

The workspace permits up to one hundred open incidents, five thousand total
incident records, and ten thousand revisions per incident. The interface shows
up to one hundred reports, prioritizing open incidents and then recent resolved
reports. Earlier incident IDs remain in workspace history and exported records;
their full history can be opened directly by ID.

## Full history and export

`GET /api/workspaces/history` supplies audit, release, or incident pages. It
requires `workspaceId`; `section` is `audit`, `releases`, or `incident`, and an
incident view also requires `incidentId`. Each response contains at most fifty
records, ordered by exact audit ID, and a continuation cursor when more remain.

The first page captures an audit high-water mark under a shared workspace lock.
Later pages use that mark, excluding newly committed workspace changes. IDs remain
decimal strings rather than lossy JavaScript numbers. Cursors are signed for the
wallet, workspace, section, and incident, and expire after fifteen minutes. They
are pagination boundaries, not substitutes for a current authenticated session.
Every page repeats membership checks. Responses are private and uncached.

**Export displayed page** downloads the current bounded view. **Start history
export** downloads up to five hundred ordered records per file. Continue with the
next export batch until the interface reports completion. Each file identifies
its workspace, section, captured boundary, batch coverage, and whether earlier
records remain. The export does not silently claim that its first file contains
all history. If a request fails, successfully downloaded batches remain usable;
if a cursor expires, restart from a fresh snapshot and retain the earlier files
as a separate export. Cursor tokens are excluded from downloaded artifacts.

Release-history exports include source hashes, manifests, notes, documentation,
and recorded migration reports. They do not copy private keys or wallet signing
authority. A release publication does not deploy a replacement contract or copy
its state automatically.

No automatic deletion schedule is currently configured for workspace audit,
incident, or release history. Access is removed through membership controls;
removing a member does not erase prior records. Any later deletion policy needs a
documented migration that preserves the stated export and audit guarantees.

## Verification scope

The isolated migration suite checks more than one hundred history records,
concurrent incident edits, source-bound transaction links, lifecycle transitions,
stable pagination while new events arrive, revocation, RLS, and browser-role grants.
Run it with:

```powershell
.qualification/venv/Scripts/python.exe scripts/qualify-records.py --phase8 --saved --receipts --webhooks --operations --release-actions
```

The hosted publisher rehearsal creates a workspace and release, reads an existing
contract value, re-reads an existing unsuccessful transaction, records and resolves
an incident, and publishes a subsequent documented release. It performs no new
blockchain write, paid AI call, or external notification. This proves the tested
publisher journey; it is not customer usage, repeat-use evidence, a cross-network
state migration, or production rollout acceptance.
