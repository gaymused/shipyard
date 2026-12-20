# Testnet checkpoint acquisition

Status: internal read-only candidate acquisition. No HTTP endpoint, signing,
public payout, automatic policy installation or deployment is enabled.

The adapter reuses the existing network registry and Guardian contract-proof
verifier. Independently reviewed server configuration supplies two distinct
Ethereum operator identities, a GenLayer chain reader and expected settlement
topology. A digest guards configuration drift; it does not authenticate the
configuration author or establish provider independence.

The three Guardian policies bind the rollup's primary and secondary proxy slots
and its UpgradeExecutor proxy. The acquisition checks chain and genesis, a
common finalized Ethereum block, exact runtime and proxy state, the latest
confirmed assertion, canonical successful receipts and their exact confirmation
logs. It reconstructs the asserted GenLayer execution header and send root.
The prior trusted reference and current registry floor prevent numerical rollback
and same-height conflicts. Canonical reference checks do not constitute a full
Ethereum light client or acquire complete historical upgrade authority evidence.
Checking the earlier L2 reference by number is a canonical RPC observation; the
adapter does not reconstruct every intervening old-to-new L2 header link.

Only explicitly identified block-range or response-size limits permit a smaller
log range. Quota, authentication and HTTP 403/429 errors fail closed. A shared
deadline, method count and bounded JSON responses cover acquisition, Guardian
reads and the emergency callback. Provider-owned objects are detached before
later asynchronous work. Policy expiry and emergency permission are rechecked
before returning a result.
The injected transport must separately bound response bytes before decoding;
the adapter's JSON bound applies to the already decoded result.

Output is an observed candidate with execution disabled. A separate qualified
caller must apply approved governance policy, detect administrative changes,
persist monotonic references atomically and invalidate stale evidence. Process
restart does not renew review or turn a historical checkpoint into current state.
Submission-head and settlement-checkpoint freshness are separate policies.

Tests include synthetic transport failures and disagreements, final-check expiry,
mutable responses, bounded range adaptation, quota refusal, emergency pause,
rollback and real Guardian composition. They do not establish hosted access or
operational authority. In particular, a provider requiring archive authorization
for genesis must remain unavailable until legitimate access is configured; no
configured genesis constant substitutes for that required observation.
