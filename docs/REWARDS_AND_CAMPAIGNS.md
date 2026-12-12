# Reward visibility, campaigns and commercial gates

Checked 11 December 2026. Shipyard enables no reward claim, campaign completion,
subscription charge or billing workflow from this review.

## Reward compatibility

The installed `genlayer-js@2.2.0` provides `getContractNft` for the current per-contract
NFT layout. Its declarations identify `getDeveloperNft` as the pre-v0.6 path. This
differs from the per-developer description still present in the
[developer rewards guide](https://docs.genlayer.com/developers/decentralized-applications/developer-nft-rewards).
The Foundation's [November tokenomics document](https://portal.genlayer.foundation/assets/documents/genlayer-tokenomics-november-2026.pdf)
also describes contract-linked NFTs. Deployment evidence and the actual supported
SDK calls govern Shipyard's display; guide text alone does not qualify a runtime.

`GET /api/applications/rewards?deploymentId=...` accepts an exact recorded deployment,
uses its configured qualified network, verifies environment identity, and attempts
the installed contract-NFT lookup. Supported fee and inflation reads preserve exact
atomic GEN amounts. Inflation inspection covers at most fifty epochs. The NFT ID,
owner, last claimed epoch and environment are checked again before returning amounts.
This is a current read observation, not one atomic chain snapshot or an earnings guarantee.

A successful empty lookup is distinct from an unavailable or unsupported response.
Unavailable data is never converted into zero. The application labels test/development
GEN explicitly and does not show fiat projections. Inspection is manual, bounded,
rate-limited and read only. Claim construction and signing are unavailable. The
actual qualification deployment returned unavailable; no reward support or balance
is claimed for that deployment.

## Clarke Quest draft

The [official Portal](https://portal.genlayer.foundation/) and
[participants entry](https://portal.genlayer.foundation/participants/) were checked
alongside current network and reward references. No authoritative terms sufficient
to activate Shipyard's specific Clarke Quest draft were established. That is not a
claim that no Clarke-related activity exists. Search results and third-party campaign
descriptions do not establish Shipyard sponsorship, a naming-service deployment,
eligibility, dates, reward amounts or permission to mark a task complete.

The draft remains disabled. Activation requires the actual organizer's terms,
confirmed supported deployment identities and verifiable actions, with abuse
controls and accurate disclosures. Protocol rewards, Portal points and a prospective
Shipyard campaign must remain distinct. No token conversion or allocation is implied.

## Commercial validation

There is no recorded evidence here establishing willingness to pay for Shipyard's
recurring capabilities. Paid plans, billing, entitlements and billing webhooks remain
disabled. Existing AI provider spending limits do not authorize subscription charges.
This release does not add a payment dependency or assume that usage equals demand.

The first product workflow remains the approved Discover, inspect, use and return
experience, supported by saved exact deployments, watch controls, receipts and history.
Qualification fixtures demonstrate tested behavior; they are excluded from claims
of customer adoption or return use. Real task completion, reasons for returning,
support requests and willingness-to-pay evidence must be observed before commercial
activation. Privacy, retention, plans, cancellation and recovery disclosures must
match any future paid offering before it is enabled.
