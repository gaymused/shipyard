# Faucet integration status

Recorded 2026-12-21. Public claims are disabled. The original controlled-payout criterion 2.4 remains passed for its finalized historical 0.001 GEN transaction. New public-faucet functionality is separately qualified; original acceptance remains 28 passed, 15 blocked and zero failed.

| Condition | Current classification | Evidence and remaining work |
| --- | --- | --- |
| GitHub identity, state/PKCE, account age, SIWE wallet ownership and Turnstile validation | Implemented; hosted configuration and evidence missing | Existing authentication/admission modules and boundary tests. Real staging OAuth callback, fresh widget token and browser tests remain. Manual dashboard settings are supported without a management token. |
| Public claim HTTP boundary | Implemented; execution intentionally unbound | `/api/faucet/claim` accepts only a bounded request ID, enforces same-origin/joint identity/durable quotas and returns no-store responses. Client amount, recipient, fees, nonce, signer and finality facts are rejected. Without a qualified operation it returns unavailable before consuming admission. |
| Reservation-to-signer-to-settlement composition | Implemented locally; hosted runtime binding incomplete | `lib/faucets/public-operation.ts` composes existing controls and rechecks identity, pause, policy, treasury and nonce at signing boundaries. Synthetic module tests are not a live payout or a hosted signer qualification. |
| Qualified isolated signer and canonical reader host | Code/runtime integration incomplete; hosted security evidence missing | A reviewed server host must bind the exact restricted signer, durable journals, independently authenticated chain observations and emergency controls. Environment flags alone cannot enable the public route. No source-held private key or browser signer substitutes for that host. |
| Interrupted unsigned reservations | Recovery workflow incomplete for public activation | Ambiguous allocations remain locked. Do not autoexpire, reset a nonce, clear a journal or retry signing. A reviewed operator disposition must prove no signing/broadcast can occur before any release; an unproved outcome remains pending. |
| Durable records and recovery | Locally and partially hosted-tested; hosted security evidence incomplete | Real isolated Redis concurrency and application reconnect tests and hosted database tenant/restore tests exist. Temporary Redis availability and same-cluster application-schema restoration do not prove retained provider restart, independent disaster recovery or hosted signer isolation. |
| Public accounting, personal history and administration | Implemented; qualified hosted data source missing | Only finalized, canonically verified journal entries may contribute operational analytics. Historical payout evidence is not imported as current public-ledger activity without verified identity binding. |
| Treasury | Funding missing | A dated official-RPC balance observation was 0.00899979 GEN. A complete 50 GEN payout plus 10 GEN retained reserve requires at least 59.99100021 additional GEN before fees and other reservations. This is a lower bound, not an authorized funding request or exact execution quote. |
| Distribution activation | Owner authorization required | The previous single controlled payout authorization is consumed. No new payout, public activation or automatic refill is authorized. Fund and qualify the exact approved treasury and fee/debit budget first. |

The global daily amount remains configurable with a 50 GEN default. It is distinct from the individual 50 GEN entitlement every rolling 168 hours, the 50 daily claim-count ceiling and the 350 GEN rolling-week distribution limit. A restricted signer's explicitly approved lifetime allocation is another independent limit. It never automatically renews with the weekly quota and must not be reset to bypass exhausted authority.

## Safe recovery procedure

1. Suspend new admission and signing while preserving monitoring. Read the exact request, public reservation, preparation lock, managed reservation and original signing journal; record their digests and source/runtime identities privately.
2. Inspect the durable signing stage. If signing may have begun, preserve the original raw transaction/hash and reconcile that original identity with qualified canonical readers. Never infer non-broadcast from a missing response or latest nonce alone.
3. If finality is established, use the existing reconciliation and terminal-archive path. Release the preparation lock only after the public and managed terminal states, retained signing snapshot and independently observed nonce progression agree.
4. If no signing binding exists or the unsigned disposition cannot be proved atomically against concurrent signing, retain the lock. Public activation remains blocked until a reviewed disposition path exists. Do not claim this manual inspection has cancelled or refunded anything.

Configuration instructions: [two-service staging checklist](FAUCET_STAGING_SETUP.md). Broader evidence and explicit limitations: [hosted qualification](HOSTED_STAGING_QUALIFICATION.md).
