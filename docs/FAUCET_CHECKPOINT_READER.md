# Native faucet checkpoint evidence verifier

Status: isolated internal implementation, inactive. It does not acquire RPC data,
qualify operators, sign, broadcast, modify journals or enable public payouts.
The existing two-operator canonical reader remains unchanged.

`lib/faucets/checkpoint-canonical-reader.ts` verifies bounded native-transfer
evidence against a separately configured testnet checkpoint policy. The policy
and expected digest must come from reviewed server configuration. A matching
digest detects drift; it does not establish who is entitled to configure trust.
Neither value may come from a claimant or an HTTP request.

The trusted acquisition layer must independently establish Ethereum finality,
the settlement contract, its implementations and administrative authority, and
the asserted execution header. It must apply an approved governance policy,
detect identity changes and revoke stale qualification. This pure verifier does
not observe upgrades or replace that layer. An expired policy fails closed.
Historical checkpoint evidence is not a current treasury balance observation.

The verifier reconstructs header ancestry, complete transaction and receipt
tries for the bounded payout block, and four sender/recipient account proofs.
It binds the original transaction hash, recovered signer, chain and genesis
policy, recipient, nonce, exact amount, signed gas limits, maximum authorized
debit, receipt status and isolated before/after accounting. It reuses the
existing native receipt validator and returns its canonical observation shape.
Proof verification uses the established EthereumJS MPT implementation and viem;
no new cryptographic algorithm is introduced.

Supported scope is deliberately explicit: chain 4221, successful native EOA
transfers, zero priority fee, empty calldata and access list, and receipt types
`0x02` and `0x6a`. Other receipt formats and reverted outcomes return no result.
They must retain their unresolved journal state and original hash. There is no
automatic resubmission, nonce reset or fabricated failure settlement.

Input bounds include 2 MiB of UTF-8 evidence, 512 execution headers, 64 block
transactions, four account proofs with bounded nodes, and bounded receipt logs.
Transfers sharing a block with ambiguous account changes are not reconciled.
Account proofs authenticate values at their exact header roots; they do not
authenticate uncommitted RPC metadata.

Tests construct deterministic synthetic transactions, tries and account proofs
locally. No fixture is funded or broadcast. Semantic rejection fixtures rebuild
their transaction, receipt or state roots and header links. Their injected trust
policy is a test fixture, not production authority or actual consensus execution.
Actual historical-packet verification remains separate private evidence.

Before any operational integration, qualify acquisition and administrative
invalidation, retained hosted journals, restricted signer isolation, current
freshness, recovery, independent security review and release controls. Passing
this module's tests does not qualify those dependencies or authorize a payout.
