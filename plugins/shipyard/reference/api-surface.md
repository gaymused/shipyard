# Shipyard API Surface

## Read operations

| Capability | Interface | Notes |
| --- | --- | --- |
| Environment catalog | `GET /api/networks` | Deployed configuration, SDK version, and environment identity. |
| Hosted readiness | `GET /api/networks?check=studionet` | Rate-limited identity and capability check. No signing. |
| Contract discovery | `GET /api/registry?network=<id>` | Shipyard-recorded contracts, currently capped at 200 per request. Not complete chain enumeration. |
| Source and verification facts | `GET /api/verify?address=<address>&network=<id>` | Stored source, source-match status, and available attribution. |
| Template catalog | `GET /api/templates` and `?id=<id>` | Metadata or a built-in example. Example source is not a security certification. |
| Public builders | `GET /api/builders` and `/api/builders/<wallet>` | Existing reputation and activity views. |
| Public activity | `GET /api/activity` | Registry-related activity. |
| Session | `GET /api/auth/session` | Requires the browser session cookie for authenticated facts. |
| Deployment history | `GET /api/history` | Existing analytics-derived history; authoritative server transaction records remain planned. |

Raw contract reads, code retrieval, schema generation, and transaction queries
use the matching GenLayer SDK against the selected RPC. Shipyard does not expose
a generic HTTP contract-call endpoint.

## Reviewed wallet operations

Deploy and write use the shared transaction service. The service verifies
environment identity, validates contract arguments, quotes fees, obtains user
review, rechecks the policy, and submits through the selected wallet connector.
The agent never receives private keys or signs transactions.

`POST /api/verify` uses a wallet-authenticated browser session. SIWE itself does
not submit a blockchain transaction. Source verification and deployer
attribution are separate facts.

`POST /api/registry/record` records a deployment. Do not treat this API's
acknowledgment as proof that the chain executed successfully.

## Environments

Use `/api/networks` as the deployed source of truth and
`lib/genlayer/networks.ts` for a local checkout. Studionet is the default.
Studio-dev and Localnet are separate environments. Clarke and Bradbury require
qualified node configuration and distinct consensus identity despite sharing
chain ID 4221. Asimov remains available for historical records, with new writes
disabled. Mainnet is not configured.

## Handoff and recovery

`/handoff` accepts deploy, write, and verify intents. Deploy source uses LZString;
write arguments use a JSON array. A write may provide `value` as a decimal GEN
amount. The page presents the action and fee review before wallet approval.

Deploy results include `outcome` and the compatibility `pending` field. Write
results include `outcome`. Only `outcome: finalized` establishes successful,
finalized execution. A pending result preserves its ID and must be tracked.
An `ok` envelope alone must not be interpreted as final execution success.

The browser retains submission IDs, settlement hashes, and supported recovery
history. These records are local to that browser. Loopback, relay, and manual
return transports are described in [Wallet handoff](wallet-handoff.md).
