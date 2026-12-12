# Application concerns and moderation

Signed-in users can report misleading descriptions, impersonation, spam, unsafe
actions or another factual concern on an exact recorded deployment. Reports are
allegations. They do not hide a listing, change source matching, alter deployment
evidence or create reputation. Publisher replies and moderator dispositions are
attributed statements, not independent contract security certifications.

## Access and history

Report text, reporting wallet and updates are visible only to the reporter, the
recorded deploying wallet and explicitly appointed moderator wallets. Contract-wallet
sessions must cover the recorded deployment's chain. Another wallet sees no private
reports. Private API responses are uncached. Anonymous requests are rejected.

Reporters can withdraw their open reports. Recorded publishers can respond. Only
wallets in the operator-managed `community_moderators` table can resolve or dismiss
an open report, with an explanation. Publishers cannot appoint themselves or treat
a response as a resolution. No moderator is assigned by inference. The owner must
provide the actual moderator wallet address before that authority is activated.
The existing public admin and evidence-maintenance dashboard remains open by the
owner's choice; it cannot grant moderation authority or read private report text.

Each accepted update increments a checked revision and appends immutable history.
Stale updates return 409. Resolved, dismissed or withdrawn reports are closed and
cannot be rewritten through the report API. Withdrawal retains the original text
and history. No automatic report deletion schedule is configured. Users should not
include keys, signatures, secrets or private personal information.

## Submission limits

The service accepts at most three reports per wallet per hour, one active report
per wallet and deployment, fifty active reports per deployment, and five hundred
new reports across the service per day. Transaction locks enforce these limits under
concurrent submissions. Withdrawal does not reset the hourly bound. Text is limited
to two thousand characters; supported categories and fields are strictly allowlisted.
API requests also use durable production quotas and same-origin browser mutations.

`GET /api/applications/reports?deploymentId=...` returns the latest fifty reports
visible to the signed-in wallet, together with their history and current role.
`POST /api/applications/reports` accepts `file`, `respond`, `withdraw`, `resolve`
or `dismiss`. Actor identity and contract-session chain come from the server session.
Clients cannot supply roles or substitute another reporting wallet.

The database denies browser roles access to all reporting tables and privileged
functions. The service role operates through server-verified sessions; moderator
assignment remains an operator action following the owner's explicit instruction.

## Recorded usage

Discovery shows recorded successful contract writes and distinct submitting wallets
for each exact deployment environment and target. These counts come from independently
admitted finalized successful write observations. Client analytics, report volume,
old profile counters and another environment cannot inflate them. Unsupported usage
responses remain unavailable rather than becoming zero. Counts do not represent
unique people, complete network activity, customer demand or measured retention.

Qualification covers concurrent submission, private boundaries, publisher/moderator
separation, stale revisions, immutable updates, withdrawal, spam limits and exact
environment usage counts. The hosted journey submitted an explicit owned test
record, rejected a duplicate and unappointed resolution, recorded a publisher reply,
and withdrew it while preserving three history entries. No actual misconduct was
alleged and no moderator was appointed by that test.
