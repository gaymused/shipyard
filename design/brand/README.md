# Shipyard identity

The approved mark combines an angular anchor with a checker head. It carries forward Shipyard's maritime name and square motif in a monochrome identity.

`shipyard-modular-anchor-concept.png` records the approved visual direction. Production geometry lives in `lib/brand.ts`; `components/brand/BrandMark.tsx` renders it in the application's current text color. The hero typography is independent of this identity and remains unchanged.

Use `public/brand/shipyard-mark-black.svg` on light backgrounds and `public/brand/shipyard-mark-white.svg` on dark backgrounds. Preserve the proportions, keep clear space around the mark, and avoid shadows, gradients, outlines, or decorative effects. The favicon uses an opaque black tile for contrast in browser and wallet interfaces.

The application, landing page, public pages, and social preview share the same geometry. Static SVG and PNG exports must be regenerated whenever that geometry changes. `public/shipyard-logo.png` is the 1024-pixel tile, and `app/apple-icon.png` is the 180-pixel home-screen icon.
