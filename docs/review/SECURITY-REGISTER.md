# Shipyard public source review security register

This projection records the status and remaining release gates for each issue. Internal findings, operator details and private verification materials are retained in the private engineering register.

| ID | Control | Evidence scope and release disposition |
| --- | --- | --- |
| S1 | Privileged maintenance | Local authorization and durable ledger checks reviewed. Hosted permissions and operator qualification remain open. |
| S2 | Contract-wallet tenant isolation | Existing private-access containment remains enforced. Complete principal coverage and hosted isolation remain open. |
| S3 | Deployment trust | Separate consensus identities and fail-closed operation gates. Current Clarke and Bradbury operational qualification remains open. |
| S4 | CSP and error privacy | Local privacy and capability checks reviewed. Hosted enforcement remains open. |
| S5 | Origin and durable limits | Local origin, request handling and limit checks. Hosted ingress and persistence remain open. |
| S6 | Release integrity | Local source, build and package evidence. Production release protections remain subject to separate verification. |
| S7 | Read semantics and provider limits | Exact amount handling and scoped read observations. Historical and latest-state provenance remain distinct. |
| S8 | Dependencies | Scoped dependency review and advisory checks retained. Repeat against the release dependency set. |
| S9 | Session revocation | Local authorization and storage-failure verification. Hosted durability and revocation recovery remain open. |
| S10 | Evidence freshness | Local deployment-bound evidence checks and historical labeling. Live runtime and operational evidence remain gated. |

Managed payout, bridge execution, live messaging and Mainnet signing remain disabled. Independent internal review is scoped to the recorded code and evidence.

The 2026-12-20 isolated faucet signer compatibility finding was remediated by canonical signed transaction validation. Independent source review and targeted regressions passed. The original uncertain signing reservation remains paused; automatic retries and public claims remain prohibited. Operational qualification remains open.


2026-12-20 authentication and settlement review: internal independent review identified that session-key rotation would change GitHub account cooldown identity. A separate mandatory stable identity HMAC key and regression test resolve that finding. Durable session endpoint limits, OAuth browser/state/PKCE binding, exact Turnstile hostname/action, one-use admission and request/reservation identity binding were reviewed. Read-only settlement validates retained signed transaction identity and canonical account accounting without signing or replay. Hosted canonical-reader, signer, restore and authorization verification remain release gates. No public payout capability was enabled and no external audit certification is implied.
