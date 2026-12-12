---
name: verify-contract-source
description: Verify and publish a GenLayer Intelligent Contract's source on Shipyard, and optionally attribute it to the user's wallet. Use when a user wants to verify source authenticity or claim a contract. Gasless SIWE sign-in via a browser popup.
allowed-tools: Read, WebFetch, Bash
---

# Match recorded deployment source

Fetch `GET /api/verify?address=...&network=...&environmentId=...` for the exact
recorded deployment. Source matching, proven deployer, runtime compatibility and
security review are separate facts. Do not describe a source hash as a security
certification or normalize meaningful Python string contents.

When the user requests source publication, register a version 2 handoff using
`POST /api/handoff/requests`: `operation: "register"`, `v: 2`, and parameters
containing `action: "verify"`, `network`, `address`, exact encoded `source`, and
optional `deployTx`. Source uses LZString `compressToEncodedURIComponent`.

Follow [reviewed wallet handoff](../../reference/wallet-handoff.md), present the
returned clickable `reviewUrl`, and open that exact URL. The user initiates the
operation. SIWE may request an authentication signature from their own wallet;
source matching does not submit a chain transaction. Never request private keys,
seed phrases or signing credentials. Source belongs in the registration body.

Poll using the independent capability and validate the envelope's request ID and
action. Re-read the server's exact-environment source evidence independently after
completion. `verified: true` means a source match under the endpoint's evidence
rules, not arbitrary contract correctness. Attribution requires confirmed deployment
identity and the recorded deploying wallet. Matching source from another wallet
must not create deployer credit. A transport result alone is not acceptance evidence.
