---
name: shipyard-networks
description: Reference for Shipyard environment availability, deployment identity, compatibility checks, fees, and faucets.
allowed-tools: Read, WebFetch
---

# Shipyard Environments

Query `GET https://genshipyard.com/api/networks` for the deployed application's
current catalog. A local checkout can differ from the public deployment until
its changes are released. Use `?check=studionet` for a bounded hosted readiness
check. Localnet checks must run on the user's computer.

| Identifier | Wallet chain ID | Treatment |
| --- | --- | --- |
| `studionet` | 61999 | Default hosted development. Check identity and live fees. |
| `studio-dev` | 61997 | Separate preview, subject to resets. |
| `localnet` | 61127 | A local v0.6-compatible Studio instance. |
| `testnet-clarke` | 4221 | Requires a qualified configured Intelligent Contract node. |
| `testnet-bradbury` | 4221 | Requires a qualified Phase 3 node. Protocol preview. |
| `testnet-asimov` | 4221 | Historical access only. New transactions are disabled. |

Clarke and Bradbury share a wallet chain but use different AddressManagers and
consensus deployments. Verify the selected deployment, not just chain ID. The
L2 RPC cannot replace a node exposing Intelligent Contract methods. No mainnet
target is implemented. `studio-next` is not a separate network preset.

Use the catalog's `writeEnabled`, `unavailableReason`, `deploymentId`, and
capability check result. A configured URL does not prove compatibility.
Unknown capability results must stop dependent writes.

## Fees and funding

Deployments and writes require a fee review. Determine gasless operation from
the live estimate, not the environment name. Protocol deposits, transferred GEN,
wallet gas, consumed fees, and refunds are different amounts.

Use the catalog's faucet URL. A faucet link click does not prove a request was
accepted or that tokens arrived. Refresh the actual balance after the user
completes the faucet workflow.

## Runtime and generation

The integration pins SDK 2.2.0 and requires the compatible consensus family.
Runner and source syntax must match. Current executor and existing template
runners are recorded in `lib/genlayer/runners.ts`; deployment requires a live
schema check. Do not replace a pinned runner independently of its source.

Contract generation uses the application's configured OpenRouter model. Do not
infer that other models are globally unavailable from the current allowlist.
