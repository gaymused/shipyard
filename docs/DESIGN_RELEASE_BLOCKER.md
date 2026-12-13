# Resolved design release blocker

The owner authorized production deployment after verification. The release now
runs at https://genshipyard.com from application commit
`9ae8fa4`, Worker version `1598e794-30c4-4692-888c-14ccedd4906f`.
The previous restoration target remains
`c8a82433-ef57-4c3a-b495-d769296f960b`.

## Cause and correction

The document head imported `THEME_BOOTSTRAP` from a module marked `use client`.
That value became a client reference in the React server-component payload.
When the head suspended and replayed, React could restore its hydration cursor
inside the head and match body content against injected adapter scripts.
This matches [React issue 37551](https://github.com/react/react/issues/37551).

The bootstrap string now lives in `lib/appearance-bootstrap.ts`, a plain module.
The server layout renders the value directly. Appearance preferences, metadata,
server-side wallet cookies, and normal Worker response streaming are preserved.
The wallet account dialog also has dedicated responsive styles, spaced buttons,
44px touch targets, address wrapping, and background scroll locking.

Removing analytics Suspense, buffering HTML, removing injected script nodes,
using a client Script component in the head, and making the layout synchronous
did not reliably resolve the failure. Those experimental changes were removed.
Do not reuse the earlier successful short runs as evidence for those approaches.

## Verification

GitHub CI passed for the application commit, including tests, type checking,
lint, both builds, dependency audit, and Worker packaging. Staging passed twelve
fresh Chromium and WebKit hydration cases in both themes. Each retained the
original server-rendered main element, with no page errors. Six responsive
hero/navigation cases and six chart cases also passed, including chart failure
handling and tested accessibility checks.

Production passed all seventeen HTTP/session checks. Anonymous private requests
were rejected, an unfunded qualification identity established a secure HttpOnly
session, and the live activity API returned twenty-four verified GenLayer blocks.
The canonical redirect and skills subdomain passed. The provider comparison found
no route, domain, or scheduler drift. Daily cron remains `10 0 * * *`; outbound
webhook dispatch remains unscheduled.

Production desktop and mobile responsive checks passed in both themes, including
navigation and preservation of the original hero fonts. Earlier repeated browser
runs were interrupted by a loading timeout and `ERR_NETWORK_IO_SUSPENDED`; those
interrupted runs are not counted as complete. Completed production loads showed
no hydration error after the final correction.

All six production chart cases passed in Chromium and WebKit at desktop and
phone widths, with no horizontal overflow or tested accessibility violations.
Failed refresh retained the previous data with a warning; initial unavailability
showed an explicit error without fabricated activity.

Operational evidence, deployment logs, screenshots, and detailed chart results
are retained in `.qualification/design-review`. Automated WebKit checks do not
establish physical iPhone wallet compatibility. No paid generation or funded
contract transaction was used during this release verification.
