# Decision receipts

`GET /api/receipts?environmentId=NETWORK:IDENTITY&hash=TRANSACTION_ID`
downloads a version 1 receipt from server observations. Both identifiers are
required. The endpoint does not run the contract or request a wallet signature.
The response is public protocol evidence and carries `Cache-Control: no-store`.

The receipt distinguishes protocol finality, execution success, and consensus
outcome. A VM return alone does not establish successful execution. A source
reference is included only when the target has one recorded deployment in the
exact environment; ambiguous deployment histories remain unbound.

Signed-in senders can refresh an existing transaction through
`POST /api/transactions` with its network and transaction ID. The server reads
the network independently and verifies the submitting address. Terminal
observations retain a separate immutable snapshot, without replacing the original
lifecycle evidence. `receiptRecorded` reports whether a snapshot was retained.
Nonterminal observations do not create a terminal receipt snapshot.

Snapshots contain these bounded fields:

- Calldata bytes, up to 8 KiB, encoded as hexadecimal. SDK-decoded calls that
  require reencoding are labelled separately from original RPC calldata bytes.
- GenVM result bytes, up to 8 KiB, encoded as canonical Base64 with the supported
  result code. This is a return or error payload, not validator reasoning.
- Exact aggregate deposited, consumed, and refunded protocol fees when the
  supported settled accounting format passes consistency checks. These amounts
  exclude transferred value and wallet gas and do not attribute individual refunds.
- Transferred value when the RPC supplies an exact supported integer.

Integers in calldata retain their binary encoding. Bytes, strings, addresses,
maps, and integers are not flattened into ambiguous JSON values. Consumers should
decode calldata with a compatible GenLayer SDK. Unsupported, unsafe, oversized,
or absent evidence is represented as unavailable, never as zero or success.

Up to eight distinct terminal snapshots are retained per transaction. Identical
observations are idempotent. When that limit is reached, lifecycle syncing still
works and `receiptRecorded` is false for a new snapshot. The download exposes the
latest retained snapshot, its observation time, and its SHA-256 content digest.
The digest covers the PostgreSQL JSONB text representation of `details`; it is
not a signature, a network proof, or a hash of the complete downloaded receipt.
Snapshots currently remain with the underlying transaction record. No automatic
receipt deletion schedule is configured.

Complete validator receipts, reasoning, configuration, logs, signatures, and
contract storage snapshots are excluded. Recovery eligibility requires fresh
protocol checks. A downloaded observation does not authorize an appeal,
cancellation, top-up, or retry.

## Current recovery guidance

`GET /api/receipts/recovery?environmentId=NETWORK:IDENTITY&hash=TRANSACTION_ID`
is a separate read-only, private endpoint for the original submitting wallet.
It requires a wallet session, an exact recorded contract-write identity, and the
session's supported chain for contract wallets. Checks are limited to six per
minute per wallet and client address. Responses are private and uncached.

The server checks environment identity before and after fresh protocol reads,
matches transaction, sender and target, and uses the same recovery capability
checks as transaction review. A changed environment, unavailable evidence or
mismatched identity yields no actions. Current protocol finality closes recovery
even when execution details are missing. An unsupported recovery capability is
never inferred from a retained receipt or missing fee amount.

Available appeal charges and top-up deposits use exact decimal atomic GEN units.
They are current observations, not approved fee quotes. Checking guidance sends
no signature or transaction and does not modify a stored receipt. Execution still
requires the selected wallet, current eligibility and a fresh review in the
transaction workflow. This endpoint does not reconstruct a missing original
browser submission record or missing validator reasoning.

Workspace observations expose **Check current recovery**, and downloaded receipts
include `recovery.checkHref` when their exact identity is supported. The immutable
receipt's `recovery.actions` stays empty because it cannot authorize a later action.
