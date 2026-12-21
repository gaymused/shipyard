# Bridge execution decision

Observed 2026-12-21. Existing execution remains disabled and Guardian is unchanged.

| Option | Decision | Evidence and next prerequisite |
| --- | --- | --- |
| Existing GenLayer Testnet and Base Sepolia Hyperlane route | Reject for execution in its observed configuration | Fresh pinned reads show one-validator routed multisigs and one-owner/threshold-one Safe authority over the relevant router, proxy and security controls. The aggregate three-module requirement combines pause, rate and routed validator guards; it is not three validators. |
| Alternative existing provider or canonical route | No qualified substitute identified | Current merged Hyperlane registry and Relay mainnet/testnet registries do not establish an eligible GenLayer alternative. Proposed Mainnet entries and canonical settlement documentation concern different routes and do not qualify a testnet substitute. |
| Authorized hardening of the existing route | Preferred operational path | Its owners can preserve existing assets/collateral while enrolling independently controlled validator policy and appropriately constrained administration. Operator authorization and independently verified final configuration are required. |
| Separate Shipyard-controlled hardened route | Technically feasible; not authorized or operational | Requires independently controlled validator custody, reviewed governance, routers/security modules, checkpoint publication, durable relaying, collateral or a clearly labeled synthetic asset, gas and a bounded deployment plan. Multiple keys under one operator do not establish independence. |

A GenLayer Intelligent Contract full node and personal Conduit WebSocket key are not intrinsic requirements of this EVM Warp Route. Official Hyperlane validator software supports RPC indexing and bounded development checkpoint storage. A real route still requires reliable independently operated validation, relaying and source/destination chain identity checks. A test-only local process is not a production operator partnership or independent quorum.

Fresh read-only quotes returned 8 GEN inclusive token debit for 3 GEN principal in each direction; a one-wei principal returned 2.500000000000000001 GEN. These dated observations exclude source gas, approvals and delivery availability. They are not a complete roundtrip funding estimate or an instruction to fund the rejected route. Base Sepolia ETH remains separate from GEN. No bridge funding request is appropriate before authority qualification.

## Local engineering work

The existing unsigned quote, exact approval, Guardian, settlement journal and recovery components are retained. The new Hyperlane settlement verifier decodes source Dispatch/DispatchId and token-router events, the exact packed message and message ID, destination Process/ProcessId and token-router events, and recipient asset-credit evidence. It produces observations for the existing settlement monitor only when the supplied trusted server observations agree.

The verifier does not authenticate RPC providers, finalized ancestry, contract runtime or route authority by itself. Those inputs must come from independently qualified readers and the existing Guardian policy. Client-submitted proof objects must never be accepted as that authority. It supports the inspected plain, unscaled version-three 64-byte token body; unsupported metadata, scaled assets and ambiguous or missing evidence remain unknown. No execution capability, refund or cancellation is created by a successful parse.

The unbound `lib/bridge/hyperlane-monitor.ts` joins this verifier to the existing durable settlement journal. It retains one immutable full protocol packet per original operation before reducing lifecycle observations, including the destination transaction receipt and message identity. Fresh qualified observations must corroborate the retained receipts before reporting current monitoring success. Retained packets alone are labeled historical. Repeated polling reuses the archived event timestamps rather than adding records or colliding with earlier journal timestamps. Unknown storage outcomes never authorize a transfer retry.

This monitor still requires independently qualified readers and route policy. A renewed policy cannot overwrite an old operation's evidence; reviewed revision migration is not implemented. An outage, conflicting archive or incomplete lifecycle write reports unknown and preserves the original reference. Local composition and isolated datastore tests do not establish live settlement or enable the rejected route.

## Required live qualification

Once a route satisfies the original security policy, prepare one bounded bidirectional plan with exact approved wallet/asset budgets, fee and approval limits. Preserve the original source transaction and protocol message identity, independently verify canonical destination receipt and balance credit, and exercise delayed delivery, duplicate observations, provider disagreement, emergency suspension and supported recovery. Do not describe source inclusion as destination settlement or invent a protocol refund.

Current eligible execution providers: zero. No route or criterion passes on unsigned preparation, a quote, an open registry PR or local settlement fixtures.

Official sources checked: [testnet proposal](https://github.com/hyperlane-xyz/hyperlane-registry/pull/1820), [Mainnet proposal](https://github.com/hyperlane-xyz/hyperlane-registry/pull/1819), [validator operation](https://docs.hyperlane.xyz/docs/operate/validators/run-validators), [relayer operation](https://docs.hyperlane.xyz/docs/operate/relayer/run-relayer), [multisig ISMs](https://docs.hyperlane.xyz/docs/protocol/ISM/standard-ISMs/multisig-ISM).
