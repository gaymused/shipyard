# Performance qualification

The initial JavaScript budget detects bundle regressions on an optimized local
Next preview. It uses clean Chromium contexts, a 1440-pixel viewport, and two
runs per route. Transfer sizes include browser-reported overhead. They exclude
fonts, images, and chunks loaded later by wallet or editor interactions.

| Route | Initial script transfer limit |
| --- | ---: |
| Landing | 375,000 bytes |
| Dashboard | 850,000 bytes |
| Workspaces | 760,000 bytes |
| Saved applications | 740,000 bytes |
| Deployment | 880,000 bytes |

These are current regression limits, not a claim that the bundles have reached
their final size target. Changes to a limit require a measured justification,
review of the responsible dependencies, and updated evidence. Do not increase
a limit solely to make a failed qualification pass.

Run against the optimized preview after a successful source-qualified build:

```powershell
$env:SHIPYARD_PREVIEW_URL='http://localhost:3016'
.qualification/venv/Scripts/python.exe scripts/qualify-page-performance.py
```

The report records time to first byte, DOM content loaded, and an explicit
readiness condition. Application readiness requires the wallet control to hydrate
and fonts to load. Public readiness requires a visible heading and loaded fonts.
These different conditions must not be represented as one universal interaction
metric. Unthrottled localhost timings are diagnostic; they do not establish mobile
performance, production field Web Vitals, or wallet-vendor response time.

The public provider split reduced the measured landing transfer from 749,960
to 340,533 bytes in the recorded December 11 comparison. Application routes
retain their own wallet state and SDK initialization. No unsupported adapter
store replacement is used to reduce their measured bundle size.

Remaining release measurements include editor initialization and typing,
transaction-review and tracking overhead, lower-powered mobile CPU and network
conditions, Worker response behavior, and production observation. Browser wallet
approval and protocol execution times must remain distinct from Shipyard's own
interface overhead. All three can affect the experience but require separate
measurements and evidence.
