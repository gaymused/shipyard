# Product experience

The eight public product routes use `components/products/ProductFrame.tsx`.
Their presentation is independent of the homepage and application shell. Product
discovery remains in the footer. No product links were added to application
navigation.

## Presentation system

All presentation rules live beneath `.px-product`. The base stylesheet is
`experience.css`; discovery, developer, messaging and inspection surfaces have
scoped supplementary styles. Existing Foundation controls receive overrides
only within that root. Do not change application tokens to style these pages.

The system uses a black canvas, neutral hairline borders, white primary actions
and a shared blue accent for selected states. Desktop hero headings use Inter
at 48 pixels and weight 600. Section headings use 32 pixels. Icons use a
consistent line weight. Original layered illustrations depict each product's
data and controls, with separate labels for demonstrations.

Desktop content is bounded to 1,140 pixels within a 1,220-pixel container.
Mobile gutters are 20 pixels. The hero compositions include a transfer interface,
policy inspector, shared chain diagram, asset directory, topology, message
envelope, code playground and qualification track.

Reusable primitives provide the frame, section headings and code presentation.
They deliberately do not prescribe identical page layouts. New visualizations
must communicate a real product concept and remain useful without animation.
Guardian and Bridge include original animated evidence diagrams. They play once
when visible and can be replayed with a keyboard. A reduced-motion preference
shows the static diagram and disables playback. The diagrams make no network
requests and show protocol concepts rather than live decisions.

The footer uses 14px Inter with 20px line height, weight 500 for group labels
and 400 for links. The closing action uses a 32px heading on desktop and 24px
on mobile. Motion, footer and directory styles stay inside the product frame.

## Functional boundaries

- Network discovery consumes the existing sanitized catalog. Its explicit
  read request retains abort, freshness, chain identity and exact-balance checks.
- Faucet discovery consumes the existing provider list. External eligibility,
  allocation and source dates remain visible. Local marks identify the network
  for each listing. Sources and attribution live in `public/brand/networks`.
  No managed claim is enabled.
- Bridge inspection uses exact local amount conversion and the actual route
  inventory. An unavailable route never produces an invented quote or fee.
- The Guardian demonstration calls the actual local evaluator with synthetic
  fixtures. These fixtures never enter the qualified operational inventory.
- Payload inspection remains local. The messaging and topology explorers
  explain architecture without claiming a relay, transport or successful delivery.
- SDK examples describe the actual local, unpublished development package.
  Copying an example does not execute it. No public installation is advertised.
- Readiness separates configured identities, historical evidence and outstanding
  qualification. There is no readiness percentage or public-release claim.

No presentation control initializes a wallet or supplies signing authority.
Backend APIs, registry, authentication, policy and SDK contracts remain the
sources of truth. Keep unavailable execution controls disabled in the DOM.

## Reference and review

The visual research used rendered thirdweb marketing, Bridge, Wallets, Chainlist
and Playground experiences at desktop and mobile sizes. The adaptation uses
Shipyard's branding, original copy and original diagrams. It does not reuse
thirdweb artwork, source code or assets.

Reference captures, before and after screenshots, independent review and browser
reports are private qualification artifacts. Final verification must use an
optimized artifact. Development compilation overlays are not release evidence.
Test at 360, 390, 768, 1024, 1440 and 1920 pixels, including keyboard access,
full-document accessibility, exact tool outputs and unavailable execution states.
