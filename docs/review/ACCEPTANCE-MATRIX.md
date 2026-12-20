# Shipyard source review acceptance matrix

Engineering source through `f66202d` (review branch equivalents recorded in Git history). Public-safe projection of the internal acceptance record. Test execution, operational qualification and release authorization are separate. This branch is for source review.

| Phase | Passed | Failed | Blocked | Scope and remaining acceptance |
| --- | ---: | ---: | ---: | --- |
| 0 Architecture and security | 1 | 0 | 0 | Local architecture and isolation plan reviewed. Hosted release verification remains in Phase 8. |
| 1 Networks | 5 | 0 | 2 | 1.2 and 1.7 require current Clarke and Bradbury runtime and independent operational review. Historical Mainnet read anchor verified. |
| 2 Faucet | 5 | 0 | 0 | 2.4 passed for the controlled funded payout, finalized original-hash reconciliation, journal restart, cooldown and quota denial. Public managed claims remain disabled. External directory remains available. |
| 3 Guardian | 5 | 0 | 0 | Local policy suite passed. Live provider and release gates remain in their corresponding phases. |
| 4 Bridge | 1 | 0 | 5 | 4.1, 4.2, 4.3, 4.4 and 4.6 require verified route authority, execution, settlement, recovery and independent review. |
| 5 Cross-Chain | 2 | 0 | 3 | 5.1, 5.2 and 5.4 require authenticated deployed peers, authorized relay, actual delivery and failure recovery. |
| 6 Interoperability | 3 | 0 | 1 | 6.4 requires qualified routes with observed fees, output and settlement. |
| 7 SDK | 4 | 0 | 0 | Private artifact and scoped read interfaces verified. |
| 8 Beta | 2 | 0 | 4 | 8.1, 8.2 and 8.3 require hosted controls and actual end-to-end qualification. A temporary hosted synthetic journal test passed within its limited scope. 8.6 remains deferred. |
| Total | 28 | 0 | 15 | 43 original criteria. |

See [qualification evidence](QUALIFICATION-EVIDENCE.md) and the [security register](SECURITY-REGISTER.md).
