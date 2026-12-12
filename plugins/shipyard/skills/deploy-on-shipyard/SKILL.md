---
name: deploy-on-shipyard
description: Deploy a GenLayer Intelligent Contract through Shipyard, driven from your CLI. Use when a user wants to deploy a .py contract to an enabled environment from the current catalog. The user signs the deploy transaction in their own wallet via a browser popup.
allowed-tools: Read, Grep, Glob, WebFetch, Bash
---

# Publish a contract deployment

Fetch `/api/networks` and choose a currently available qualified environment. Use
`/api/templates` for versioned examples or review the supplied Python/package source.
Template qualification belongs to the exact source hash and runtime. Validate the
actual code and constructor types; review external data and model dependencies.

Register a version 2 handoff with `POST /api/handoff/requests`: `operation:
"register"`, `v: 2`, and parameters containing `action: "deploy"`, `network`,
encoded `source`, and optional encoded constructor `args`. Source uses LZString
`compressToEncodedURIComponent`. Constructor arguments are a JSON object encoded
with the same function. Values and names must match the runtime schema.

Follow [reviewed wallet handoff](../../reference/wallet-handoff.md). Present the
returned clickable `reviewUrl` and open that exact URL. The user initiates deployment,
reviews current compatibility and the fee deposit, and approves their own wallet.
Never request keys, sign for the user or auto-click deployment. Keep capabilities
private and source/arguments out of the browser query string.

Poll with the independent capability. Retain transaction and settlement IDs if
finalization is pending or result delivery fails. A transport result is not proof
of successful deployment. Independently verify the exact environment, sender,
source, actual deployment transaction, accepted execution, finality and deployed
address. The independent write endpoint does not qualify deployments. Reconcile an
existing submission before preparing another deployment.

Where publication is requested, use the source-matching workflow separately.
Workspaces preserve exact-source releases and reviewed action configuration; saving
an application release does not redeploy, copy state or roll back blockchain state.
