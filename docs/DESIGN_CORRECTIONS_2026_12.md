# Product design corrections

> Historical design checkpoint. The approved redesign and subsequent corrections are deployed. See [current status](CURRENT_STATUS.md); earlier publication holds below describe their recorded checkpoint.

This work updates the local application after implementation closeout. It does
not authorize staging or production deployment.

## Reference evidence

The reference was inspected on December 12, 2026 using the published page styles
and Thirdweb's public dashboard source:

- [Thirdweb landing page](https://thirdweb.com): Inter for the main interface;
  Commit Mono appears in its marketing font assets.
- [Dashboard layout](https://github.com/thirdweb-dev/js/blob/main/apps/dashboard/src/app/%28app%29/layout.tsx):
  `Inter` from `next/font/google`, Latin subset, swap display.
- [Full-width sidebar](https://github.com/thirdweb-dev/js/blob/main/apps/dashboard/src/%40/components/blocks/full-width-sidebar-layout.tsx):
  grouped links, Lucide icons, a separate resource footer, and mobile navigation.
- [Sidebar primitives](https://github.com/thirdweb-dev/js/blob/main/apps/dashboard/src/%40/components/ui/sidebar.tsx):
  16rem desktop width, 3rem collapsed width, and 18rem mobile sheet width.
- [Content sidebar](https://github.com/thirdweb-dev/js/blob/main/apps/dashboard/src/%40/components/blocks/Sidebar.tsx):
  14px navigation, 16px icons, rounded selection backgrounds, and muted inactive links.

Shipyard uses the verified font families and navigation measurements with its
own routes and content. Inter replaces the previous font policy at the owner's
request. Code remains monospaced in Commit Mono. The hero alone retains its original
Space Grotesk and italic Instrument Serif typography at the owner's subsequent
request. Fonts are self-hosted with
their license notices. Browser access to the remote reference was unavailable;
the evidence above establishes source and stylesheet details, not a visual
certification of every authenticated Thirdweb screen.

## Landing page corrections

- Removed the scroll-linked translation of the hero description and actions.
  Previously the lower content moved down by 16% of the scroll distance while
  surrounding content remained in normal document flow.
- Mobile height-only resize events no longer recreate the field render targets
  as the browser toolbar changes during scrolling. Width and orientation changes
  still resize the renderer.
- Removed blend-mode text from the hero while preserving its original heading
  typefaces, capitalization, and scale.
- Preserved the owner-approved field console and visual reference. The console
  controls the decorative field; it does not control blockchain activity.
- Replaced capability preset buttons with actual Discover, Build, Open contract,
  and Transactions destinations. The old buttons deliberately scrolled to the
  hero after applying an animation preset.
- Restored the patterned bar chart in its original figure location with real
  transactions from the latest 24 consecutive GenLayer testnet L2 blocks.
  The shared chain serves Clarke and Bradbury; counts are chain transactions,
  not Intelligent Contract completions or Shipyard usage. Chain ID and genesis
  are verified, and incomplete or inconsistent block windows are rejected.
  The chart refreshes every 30 seconds while visible, labels retrieval and block
  timestamps, preserves the last result after refresh errors, and exposes a
  readable data table. Studionet's placeholder block responses are not plotted.
  Registry indexing progress remains available on Status and in discovery.
- Replaced the appearance dropdown with labelled sun, moon, and system buttons.
- Replaced select arrows and supplied explicit option foregrounds, backgrounds,
  and color schemes for both themes.
- Added Resources and Connect footer groups, legal links, and an explanation of
  Shipyard's approach in place of implementation details in the colophon.

## Application corrections

The app shell now groups Overview, Discover, Saved, and Transactions together,
followed by publishing and development workflows. Help, Status, Settings, and
Agent integration appear in the resource footer. The internal design reference
is no longer part of user navigation.

Desktop navigation collapses to icons and remembers that preference when
storage is available. Mobile uses a labelled modal sheet with native focus
containment, Escape dismissal, a close button, scroll locking, and route-change
dismissal. Both use the same links and active-route calculation.

Shared typography, neutral surfaces, heading sizes, buttons, cards, and inputs
apply across discovery, contract interaction, deployment, workspaces, saved
items, transaction history, settings, and administration. The overview uses a
direct page title instead of a second marketing headline. Wallet selection,
source editing, public reading pages, and social images also use the new fonts.

## Page review

Two pages fill concrete navigation gaps:

| Page | Purpose |
| --- | --- |
| `/help` | Getting started, wallet connection, signing, costs, transaction recovery, and support destinations. |
| `/status` | Read-only checks of configured hosted environments and registry coverage, without requiring a wallet. |

Existing pages already cover discovery, application detail, publishing,
workspaces, saved collections, transaction history, settings, examples,
environment comparison, builder profiles, agent integration, journal articles,
privacy, and terms. Those workflows should be improved in place. Additional
pricing, billing, campaigns, team management, or uptime-history pages would
imply capabilities or evidence that this design pass does not establish.

Further visual adjustments should follow review of the local implementation.
No deployment is included in this work.

## Verification

- The existing suite passed 391 tests, with 75 optional tests skipped. Seven
  additional activity tests passed for chain identity, genesis, continuity,
  missing blocks, placeholder responses, transaction counts, and bounded output.
- TypeScript, ESLint, the credential source check, and the copy check passed.
- Next.js production compilation and the Cloudflare Worker build passed. No
  publishing command was run.
- Twenty-four Chromium page checks covered the landing page, dashboard, Help,
  and Status at 1440px, 390px, and 320px in both themes. No horizontal overflow,
  page errors, or tested accessibility violations were found.
- Six final hero checks confirmed the original fonts. WebKit mobile navigation
  opened, followed a link, dismissed, and restored document scrolling in both
  themes at 390px and 320px.
- Six live chart checks in Chromium and WebKit covered 1440px, 390px, and 320px.
  All rendered 24 real blocks without overflow or tested accessibility errors.
  A failed refresh retained the previous chart with a warning; an initial
  failure showed an unavailable state without invented bars.
- The local API returned HTTP 200 with a verified contiguous block window,
  reused its cached snapshot, and rejected an unsupported network with HTTP 400.
- Product screenshots were captured from the updated local application after
  loading the real application details. No wallet signature or write was used.

Local evidence is retained under `.qualification/design-review`. Browser tests
are automated checks, not a claim of physical-device wallet certification.
