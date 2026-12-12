---
name: interact-with-contracts
description: Call methods on a deployed GenLayer Intelligent Contract via Shipyard. Read methods run autonomously; write methods are signed by the user's wallet via a browser popup. Use when a user wants to read or write a contract method.
allowed-tools: WebFetch, Bash, Read
---

# Use a deployed application

Read `/api/networks` and the deployment's exact environment identity. Discover
source provenance and recorded methods through the registry, then retrieve the
current runtime schema using the matching GenLayer SDK. Source matching is not a
security review. A shared address on different environments is not one deployment.

Read-only methods run through the SDK against the selected qualified RPC and need
no wallet signature. Shipyard does not expose a generic HTTP contract-call API.

For a write, retain the exact original intent and register a version 2 request with
`POST /api/handoff/requests`: `operation: "register"`, `v: 2`, and parameters
`action: "write"`, `network`, `address`, `method`, optional plain JSON array `args`,
and optional decimal GEN `value`. Keep source and arguments out of the review URL.
Follow [reviewed wallet handoff](../../reference/wallet-handoff.md).

Present and open the returned `reviewUrl`. The user initiates execution, reviews
protocol deposit and transferred value separately, and approves their own wallet.
Never hold keys, auto-click execution or bypass wallet review. Poll using the
independent polling capability and retain pending or unsuccessful transaction IDs.

Independently verify sender, target, exact calldata, environment, source, value,
fee bound, accepted execution and finality. The qualified Studio write endpoint
`POST /api/handoff/verify-write` accepts retained original intent; HTTP 200 and an
`ok` transport envelope alone do not establish execution success. Re-read the
relevant view when the user task requires a resulting state check. A matching old
transaction is not proof of a newly signed handoff. Never retry after a transport
failure until the actual submitted transaction has been reconciled.
